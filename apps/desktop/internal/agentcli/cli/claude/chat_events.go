package claude

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// The agent's stream, message by message, as timeline items and session
// state. Everything here runs on the reader goroutine with c.mu held.

// A failed request, said in words. Anything not listed falls back to the
// agent's own code for it.
var requestErrors = map[string]string{
	"authentication_failed": "The agent isn’t signed in, or its sign-in has expired.",
	"billing_error":         "The agent’s account has a billing problem.",
	"overloaded":            "The agent’s service is overloaded right now. Try again in a moment.",
	"server_error":          "The agent’s service had an error. Try again in a moment.",
}

// The failed requests worth simply trying again.
var retryableErrors = map[string]bool{"overloaded": true, "server_error": true, "unknown": true}

func taskKind(t string) string {
	switch {
	case t == "":
		return "other"
	case strings.Contains(t, "agent"):
		return "agent"
	case strings.Contains(t, "bash") || strings.Contains(t, "shell"):
		return "command"
	default:
		return "other"
	}
}

// errorNotice is a notice for something that went wrong, offering sign-in
// when that is what fixes it.
func errorNotice(id, text string, retry bool) chat.Item {
	it := chat.Item{Kind: "notice", ID: id, Tone: "error", Text: text}
	if signInNeeded.MatchString(text) {
		it.Fixes = append(it.Fixes, chat.Fix{Kind: "sign-in"})
	} else if retry {
		it.Fixes = append(it.Fixes, chat.Fix{Kind: "retry"})
	}
	return it
}

func (c *connection) noticeID(what string, n int) string {
	return what + ":" + c.run + ":" + itoa64(int64(n))
}

func (c *connection) setWorkingLocked(working bool) {
	if c.working == working {
		return
	}
	c.working = working
	c.host.SetWorking(working)
}

func (c *connection) handle(msg jsonObj) {
	// The agent's id for this conversation is on nearly every message; the
	// host keeps it as soon as it is known.
	if id := str(msg["session_id"]); id != "" && id != c.sessionID {
		c.sessionID = id
		c.host.SetResumeID(id)
	}
	switch str(msg["type"]) {
	case "system":
		c.handleSystem(msg)
	case "stream_event":
		c.handleStream(msg)
	case "assistant":
		c.handleAssistant(msg)
	case "user":
		c.handleUser(msg)
	case "result":
		c.handleResult(msg)
	case "prompt_suggestion":
		c.host.SetSuggestion(strings.TrimSpace(str(msg["suggestion"])))
	case "auth_status":
		if e := str(msg["error"]); e != "" {
			it := errorNotice("auth:"+str(msg["uuid"]), "The agent couldn’t sign in: "+e, false)
			if len(it.Fixes) == 0 {
				it.Fixes = []chat.Fix{{Kind: "sign-in"}}
			}
			c.host.UpsertItem(it)
		}
	case "rate_limit_event":
		c.handleRateLimit(rec(msg["rate_limit_info"]))
	}
}

func (c *connection) handleSystem(msg jsonObj) {
	uuid := str(msg["uuid"])
	switch str(msg["subtype"]) {
	case "init":
		meta := core.ChatMeta{PermissionMode: fromAgentMode(str(msg["permissionMode"]))}
		if model := str(msg["model"]); model != "" {
			if id, ok := c.modelByActual[model]; ok {
				model = id
			}
			if model != c.model {
				c.model = model
				meta.Model = model
			}
		}
		if effort := str(msg["effort"]); effort != "" {
			meta.EffortInUse = effort
		}
		c.host.SetMeta(meta)
		// A start (or /clear) may be on another model, or an empty
		// conversation: read the ring afresh.
		c.modelStarted(str(msg["model"]))
	case "status":
		// The agent can change its own mode (leaving plan mode, say).
		if mode := str(msg["permissionMode"]); mode != "" {
			c.host.SetMeta(core.ChatMeta{PermissionMode: fromAgentMode(mode)})
		}
		if str(msg["status"]) == "compacting" {
			core.SetChatCompacting(c.host, true)
			// Said more than once in a single pass: the line already up stands for it.
			if c.compacting != "" {
				return
			}
			c.compacting = c.nextCompaction()
			c.host.UpsertItem(chat.Item{
				Kind: "notice", ID: c.compacting, Tone: "info",
				Text: "Summarising the conversation so far to free up room…", Streaming: true,
			})
		} else if str(msg["compact_result"]) == "failed" {
			core.SetChatCompacting(c.host, false)
			text := "Couldn’t summarise the conversation."
			if e := str(msg["compact_error"]); e != "" {
				text = "Couldn’t summarise the conversation: " + e
			}
			c.host.UpsertItem(chat.Item{
				Kind: "notice", ID: c.settleCompaction(), Tone: "error", Text: text,
			})
		}
	case "compact_boundary":
		core.SetChatCompacting(c.host, false)
		meta := rec(msg["compact_metadata"])
		// Replaces the "summarising…" line this compaction started with.
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: c.settleCompaction(), Tone: "info", Summarised: true,
			Text: summarisedText(intOf(meta["pre_tokens"]), intOf(meta["post_tokens"])),
		})
		after, ok := num(meta["post_tokens"])
		c.compacted(int(after), ok)
	case "api_retry":
		// One line per turn, updated in place: without it a request being
		// retried just looks like a long silence.
		status := ""
		if s, ok := num(msg["error_status"]); ok && s > 0 {
			status = fmt.Sprintf(" (%d)", int(s))
		}
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: c.noticeID("retry", c.turn), Tone: "info",
			Text: fmt.Sprintf("The agent’s request failed%s. Retrying: attempt %d of %d.",
				status, intOf(msg["attempt"]), intOf(msg["max_retries"])),
		})
	case "permission_denied":
		// The agent's own safety check refused an action (auto mode).
		// Where the user is asked about it instead, this is only the note
		// of what was held; their answer is on the card.
		asked := c.opts.AskWhenBlocked && str(msg["decision_reason_type"]) == "classifier"
		reason := str(msg["decision_reason"])
		if reason == "" {
			reason = str(msg["message"])
		}
		tone := "error"
		prefix := "Not allowed"
		if asked {
			tone = "info"
			prefix = "Held for your answer"
		}
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: "denied:" + uuid, Tone: tone,
			Text: strings.TrimSpace(prefix + ": " + str(msg["tool_name"]) + ". " + reason),
		})
	case "informational":
		if str(msg["level"]) == "warning" && strings.TrimSpace(str(msg["content"])) != "" {
			c.host.UpsertItem(chat.Item{
				Kind: "notice", ID: "info:" + uuid, Tone: "error", Text: clip(str(msg["content"]), 600),
			})
		}
	case "local_command_output":
		// What a slash command printed (/context, /cost, …).
		if content := str(msg["content"]); strings.TrimSpace(content) != "" {
			c.host.UpsertItem(chat.Item{Kind: "assistant", ID: "command:" + uuid, Text: fenced(content)})
		}
	case "hook_response":
		if str(msg["outcome"]) != "error" {
			return
		}
		text := "A hook failed (" + str(msg["hook_name"])
		if code, ok := num(msg["exit_code"]); ok {
			text += fmt.Sprintf(", exit code %d", int(code))
		}
		text += ")."
		if stderr := strings.TrimSpace(str(msg["stderr"])); stderr != "" {
			text += "\n" + clip(stderr, 400)
		}
		c.host.UpsertItem(chat.Item{Kind: "notice", ID: "hook:" + uuid, Tone: "error", Text: text})
	case "model_refusal_no_fallback":
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: "refusal:" + uuid, Tone: "error", Text: clip(str(msg["content"]), 600),
		})
	case "session_state_changed":
		// The agent can go idle without a turn result (a slash command that
		// makes no request); without this the chat would stay "working".
		if str(msg["state"]) == "idle" {
			c.endStreams()
			c.setWorkingLocked(false)
			go c.refreshContext()
		}
	case "task_started":
		if tool := str(msg["tool_use_id"]); tool != "" {
			c.taskByTool[tool] = str(msg["task_id"])
			if taskKind(str(msg["task_type"])) == "agent" {
				// A sub-agent's task id is the id its conversation is filed under.
				c.tools.agent(tool, str(msg["task_id"]))
			}
		}
	case "task_progress":
		taskID := str(msg["task_id"])
		// A sub-agent's own one-line status, when it gives one.
		line := str(msg["summary"])
		if line == "" {
			line = str(msg["last_tool_name"])
		}
		if tool := str(msg["tool_use_id"]); tool != "" && line != "" {
			c.tools.step(tool, line)
		}
		if t := str(msg["subagent_type"]); t != "" {
			c.agentTypes[taskID] = t
		}
		if u := toUsage(msg["usage"]); u != nil {
			c.usageByTask[taskID] = u
		}
		for _, t := range c.running {
			if t.ID == taskID {
				c.sendTasks()
				break
			}
		}
	case "background_tasks_changed":
		running := []chat.BackgroundTask{}
		for _, raw := range arr(msg["tasks"]) {
			t := rec(raw)
			// Housekeeping the agent runs for itself isn't work to show.
			if isTrue(t["ambient"]) || str(t["task_id"]) == "" {
				continue
			}
			if st := str(t["subagent_type"]); st != "" {
				c.agentTypes[str(t["task_id"])] = st
			}
			task := chat.BackgroundTask{
				ID: str(t["task_id"]), Kind: taskKind(str(t["task_type"])), Description: str(t["description"]),
			}
			c.taskInfo[task.ID] = task
			running = append(running, task)
		}
		c.running = running
		c.sendTasks()
	case "task_notification":
		// Only tasks shown as running get an "ended" line: a foreground
		// sub-agent already has its tool call in the timeline.
		taskID := str(msg["task_id"])
		rememberOutputFile(taskID, str(msg["output_file"]))
		// The final tally, kept for the task's pane after it has ended.
		if u := toUsage(msg["usage"]); u != nil {
			c.usageByTask[taskID] = u
		}
		info, ok := c.taskInfo[taskID]
		if !ok || isTrue(msg["ambient"]) || isTrue(msg["skip_transcript"]) {
			return
		}
		c.host.UpsertItem(chat.Item{
			Kind: "task", ID: "task:" + info.ID + ":" + uuid, TaskID: info.ID, TaskKind: info.Kind,
			Text: info.Description, Status: str(msg["status"]), Usage: c.usageByTask[taskID],
		})
	case "commands_changed":
		c.commands = toCommands(msg["commands"])
		c.host.SetCommands(append([]core.ChatCommand(nil), c.commands...))
	}
}

func (c *connection) sendTasks() {
	out := make([]chat.BackgroundTask, len(c.running))
	for i, t := range c.running {
		if at, ok := c.agentTypes[t.ID]; ok {
			t.AgentType = at
		}
		t.Usage = c.usageByTask[t.ID]
		out[i] = t
	}
	c.host.SetBackgroundTasks(out)
}

func (c *connection) handleRateLimit(info jsonObj) {
	// Hitting a limit only stops the agent when there is nothing to fall
	// back on. With extra usage available it carries on, and "limit reached"
	// above a turn that is plainly still running is a false alarm.
	overage := str(info["overageStatus"])
	carryingOn := isTrue(info["isUsingOverage"]) || isTrue(info["overageInUse"]) ||
		overage == "allowed" || overage == "allowed_warning"
	if str(info["status"]) != "rejected" || carryingOn {
		return
	}
	// An event between turns says nothing of how the next one fails.
	c.failureShown = c.failureShown || c.working
	resets, _ := num(info["resetsAt"])
	if it, ok := c.limits.reported(c.noticeID("limit", c.turn), c.turn, int64(resets)); ok {
		c.host.UpsertItem(it)
	}
}

// nextCompaction is the id of the line for one more summarising pass.
func (c *connection) nextCompaction() string {
	c.compactions++
	return c.noticeID("compact", c.compactions)
}

// settleCompaction takes the line of the pass under way, or a new one if none was
// announced.
func (c *connection) settleCompaction() string {
	id := c.compacting
	c.compacting = ""
	if id == "" {
		id = c.nextCompaction()
	}
	return id
}

// ── Streaming text ──────────────────────────────────────────────────────────

func (c *connection) handleStream(msg jsonObj) {
	// A sub-agent's own text isn't the conversation's.
	if str(msg["parent_tool_use_id"]) != "" {
		return
	}
	event := rec(msg["event"])
	switch str(event["type"]) {
	case "message_start":
		c.streamMsg = str(rec(event["message"])["id"])
		// The agent also starts turns on its own (a background task
		// reporting back), not only in answer to a message.
		c.setWorkingLocked(true)
		return
	case "message_stop":
		c.endStreams()
		return
	}
	if c.streamMsg == "" {
		return
	}
	key := c.streamMsg + ":" + itoa64(int64(intOf(event["index"])))
	switch str(event["type"]) {
	case "content_block_start":
		switch str(rec(event["content_block"])["type"]) {
		case "text":
			c.blocks[key] = &streamBlock{kind: "assistant", id: key}
		case "thinking":
			c.blocks[key] = &streamBlock{kind: "thinking", id: key}
		}
	case "content_block_delta":
		b := c.blocks[key]
		if b == nil {
			return
		}
		delta := rec(event["delta"])
		more := ""
		switch str(delta["type"]) {
		case "text_delta":
			more = str(delta["text"])
		case "thinking_delta":
			more = str(delta["thinking"])
		}
		if more == "" {
			return
		}
		b.text.WriteString(more)
		c.streamed[c.streamMsg] = true
		if !b.emitted {
			b.emitted = true
			c.host.UpsertItem(chat.Item{Kind: b.kind, ID: b.id, Text: b.text.String(), Streaming: true})
			return
		}
		b.dirty = true
		c.scheduleFlush()
	case "content_block_stop":
		if b := c.blocks[key]; b != nil {
			c.finishBlock(b)
			delete(c.blocks, key)
		}
	}
}

// scheduleFlush batches deltas: a busy stream sends dozens a second, and
// each would otherwise copy the whole text so far.
func (c *connection) scheduleFlush() {
	if c.flushing != nil {
		return
	}
	c.flushing = time.AfterFunc(deltaFlush, func() {
		c.mu.Lock()
		c.flushing = nil
		for _, b := range c.blocks {
			if b.dirty {
				b.dirty = false
				c.host.UpsertItem(chat.Item{Kind: b.kind, ID: b.id, Text: b.text.String(), Streaming: true})
			}
		}
		c.mu.Unlock()
	})
}

func (c *connection) finishBlock(b *streamBlock) {
	if !b.emitted {
		return
	}
	c.host.UpsertItem(chat.Item{Kind: b.kind, ID: b.id, Text: b.text.String()})
}

// endStreams settles every block still streaming.
func (c *connection) endStreams() {
	for key, b := range c.blocks {
		c.finishBlock(b)
		delete(c.blocks, key)
	}
}

// ── Whole messages ──────────────────────────────────────────────────────────

func (c *connection) handleAssistant(msg jsonObj) {
	message := rec(msg["message"])
	blocks := asBlocks(message["content"])
	if parent := str(msg["parent_tool_use_id"]); parent != "" {
		// A sub-agent at work: its calls are shown tagged with the agent, so
		// a delegated job isn't a silent spinner.
		agent := c.tools.agentOf(parent)
		if agent == "" {
			agent = parent
		}
		for _, b := range blocks {
			if str(b["type"]) == "tool_use" {
				c.tools.started(b, agent)
			}
		}
		return
	}
	uuid := str(msg["uuid"])
	code := str(msg["error"])
	// The agent's own words for a failed request, which come as a message. The
	// notice carries them, so they aren't said again below.
	words := ""
	if code != "" && str(message["model"]) == syntheticModel {
		words = strings.TrimSpace(resultText(message["content"]))
	}
	if code == "rate_limit" {
		c.failureShown = true
		if it, ok := c.limits.failed(c.noticeID("limit", c.turn), c.turn, words, time.Now()); ok {
			c.host.UpsertItem(it)
		}
	} else if code != "" {
		c.failureShown = true
		text, ok := requestErrors[code]
		if !ok {
			text = "The agent’s request failed (" + code + ")."
			if words != "" {
				text += "\n" + clip(words, 600)
			}
		}
		c.host.UpsertItem(errorNotice("error:"+uuid, text, retryableErrors[code]))
	} else {
		c.noteUsage(str(message["id"]), str(message["model"]), rec(message["usage"]))
	}
	if words != "" {
		return
	}
	// Text that streamed is already on screen; this is the fallback for a
	// message that arrived whole.
	streamed := c.streamed[str(message["id"])]
	for i, b := range blocks {
		id := uuid + ":" + itoa64(int64(i))
		switch str(b["type"]) {
		case "tool_use":
			c.tools.started(b, "")
		case "text":
			if !streamed && strings.TrimSpace(str(b["text"])) != "" {
				c.host.UpsertItem(chat.Item{Kind: "assistant", ID: id, Text: str(b["text"])})
			}
		case "thinking":
			if !streamed && strings.TrimSpace(str(b["thinking"])) != "" {
				c.host.UpsertItem(chat.Item{Kind: "thinking", ID: id, Text: str(b["thinking"])})
			}
		}
	}
}

func (c *connection) handleUser(msg jsonObj) {
	blocks := asBlocks(rec(msg["message"])["content"])
	structured := msg["tool_use_result"]
	if str(msg["parent_tool_use_id"]) != "" {
		// A sub-agent's call finishing.
		for _, b := range blocks {
			if str(b["type"]) == "tool_result" {
				c.tools.finished(b, structured)
			}
		}
		return
	}
	for i, b := range blocks {
		switch str(b["type"]) {
		case "text":
			// A sub-agent reporting back arrives as text under the user's role.
			if report, ok := agentReport(str(b["text"])); ok && report != "" {
				id := str(msg["uuid"])
				if id == "" {
					id = c.streamMsg
				}
				c.host.UpsertItem(chat.Item{Kind: "report", ID: "report:" + id + ":" + itoa64(int64(i)), Text: report})
			}
		case "tool_result":
			c.tools.finished(b, structured)
			// The result of a call that put a command in the background
			// names the file its output goes to.
			if taskID := c.taskByTool[str(b["tool_use_id"])]; taskID != "" {
				if m := outputFileRE.FindStringSubmatch(resultText(b["content"])); m != nil {
					rememberOutputFile(taskID, m[1])
				}
			}
		}
	}
}

func (c *connection) handleResult(msg jsonObj) {
	c.endStreams()
	// Last: what went wrong belongs to the turn it ended.
	defer c.setWorkingLocked(false)
	c.streamed = map[string]bool{}
	c.compacting = ""
	c.turn++
	go c.refreshContext()
	go c.refreshTitle()
	// A failed request already reported this turn isn't reported again by
	// the turn's result.
	failureShown := c.failureShown
	c.failureShown = false
	uuid := str(msg["uuid"])
	// Turned on, but the agent answered at standard speed. Said once.
	if c.boosts.Speed != "" && !c.slowSaid && !isTrue(msg["is_error"]) {
		if why := whyNotFast(msg); why != "" {
			c.slowSaid = true
			c.host.UpsertItem(chat.Item{Kind: "notice", ID: "fast:" + uuid, Tone: "info", Text: why})
		}
	}
	reason := str(msg["terminal_reason"])
	subtype := str(msg["subtype"])
	switch {
	case reason == "aborted_streaming" || reason == "aborted_tools":
		// The user stopped it. That isn't a failure.
		c.host.UpsertItem(chat.Item{Kind: "notice", ID: "result:" + uuid, Tone: "info", Text: "Stopped."})
	case (isTrue(msg["is_error"]) || subtype != "success") && !failureShown:
		// The agent's own account of what went wrong, when it gives one: a
		// "success" result can still carry an API error.
		detail := ""
		if subtype == "success" {
			detail = str(msg["result"])
		} else {
			parts := []string{}
			for _, e := range arr(msg["errors"]) {
				if s := str(e); s != "" {
					parts = append(parts, s)
				}
			}
			detail = strings.Join(parts, "\n")
		}
		text := "The agent stopped before finishing this turn."
		if subtype == "error_max_turns" {
			text = "The agent stopped: it reached its turn limit."
		} else if detail != "" {
			text += "\n" + clip(detail, 600)
		}
		c.host.UpsertItem(errorNotice("result:"+uuid, text, true))
	}
}
