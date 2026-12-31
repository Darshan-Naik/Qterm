package claude

import (
	"fmt"
	"regexp"
	"strings"

	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

// Turning the agent's messages into timeline items. Shared by the live
// connection and by reading a transcript back, so a resumed conversation
// looks the way it did while it ran.

// Tool output kept on a timeline item. A build log or a file read can run to
// megabytes; the head is what identifies it, and the full text is in the
// agent's own transcript.
const maxResultChars = 6_000

// Where the harness's preamble to a sub-agent's report ends and the report
// itself begins.
const reportPreambleEnd = "The report follows:"

// syntheticModel is who a message is from when the agent's harness wrote it.
const syntheticModel = "<synthetic>"

func clip(text string, max int) string {
	if len(text) <= max {
		return text
	}
	cut := max
	// Never split a UTF-8 sequence.
	for cut > 0 && cut < len(text) && text[cut]&0xC0 == 0x80 {
		cut--
	}
	return fmt.Sprintf("%s\n… (%d more characters)", text[:cut], len(text)-cut)
}

// asBlocks reads message content, which is a string or a list of blocks.
func asBlocks(content any) []jsonObj {
	if s, ok := content.(string); ok {
		return []jsonObj{{"type": "text", "text": s}}
	}
	list := arr(content)
	out := make([]jsonObj, 0, len(list))
	for _, b := range list {
		if m, ok := b.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}

// toolSummary is one line that says what a tool call does, from the field of
// its input that identifies it.
func toolSummary(name string, input any) string {
	args := rec(input)
	for _, key := range []string{
		"command", "file_path", "notebook_path", "pattern", "url",
		"query", "description", "prompt", "skill",
	} {
		if pick := str(args[key]); pick != "" {
			line, _, _ := strings.Cut(pick, "\n")
			return clip(line, 200)
		}
	}
	if name == "TodoWrite" {
		return "Update the task list"
	}
	return ""
}

// resultText keeps only the text of a tool_result's content.
func resultText(content any) string {
	if s, ok := content.(string); ok {
		return s
	}
	parts := []string{}
	for _, b := range asBlocks(content) {
		if str(b["type"]) == "text" {
			if t := str(b["text"]); t != "" {
				parts = append(parts, t)
			}
		}
	}
	return strings.Join(parts, "\n")
}

// unifiedDiff is the change an edit made, from the structured result the
// agent attaches to it: hunks with real line numbers.
func unifiedDiff(structured any) string {
	patch := arr(rec(structured)["structuredPatch"])
	if len(patch) == 0 {
		return ""
	}
	var b strings.Builder
	for i, h := range patch {
		hunk := rec(h)
		if i > 0 {
			b.WriteByte('\n')
		}
		fmt.Fprintf(&b, "@@ -%d,%d +%d,%d @@", intOf(hunk["oldStart"]), intOf(hunk["oldLines"]),
			intOf(hunk["newStart"]), intOf(hunk["newLines"]))
		for _, line := range arr(hunk["lines"]) {
			b.WriteByte('\n')
			b.WriteString(fmt.Sprint(line))
		}
	}
	return b.String()
}

// createdDiff shows a file the agent wrote from nothing, which comes back
// with no hunks of its own.
func createdDiff(name string, input any, structured any) string {
	if name != "Write" || str(rec(structured)["type"]) != "create" {
		return ""
	}
	content := str(rec(input)["content"])
	if content == "" {
		return ""
	}
	lines := strings.Split(strings.TrimSuffix(content, "\n"), "\n")
	var b strings.Builder
	fmt.Fprintf(&b, "@@ -0,0 +1,%d @@", len(lines))
	for _, l := range lines {
		b.WriteString("\n+")
		b.WriteString(l)
	}
	return b.String()
}

var (
	usageRE   = regexp.MustCompile(`(?s)<usage>.*?</usage>`)
	agentIDRE = regexp.MustCompile(`(?m)^agentId:.*$`)
	// A delegated call's result names the agent that did it.
	resultAgentRE = regexp.MustCompile(`(?i)\bagentId:\s*([a-z0-9]+)`)
)

// agentResult is what a sub-agent said, without the harness's framing (a
// preamble, a usage trailer, the agent's id).
func agentResult(text string) string {
	start := strings.Index(text, reportPreambleEnd)
	if start < 0 {
		return text
	}
	body := text[start+len(reportPreambleEnd):]
	body = usageRE.ReplaceAllString(body, "")
	body = agentIDRE.ReplaceAllString(body, "")
	return strings.TrimSpace(body)
}

// toAnswers reads the answers in a question tool's structured result (or
// anything shaped like it) as question → answer.
func toAnswers(value any) map[string]string {
	raw, ok := rec(value)["answers"].(map[string]any)
	if !ok {
		return nil
	}
	out := map[string]string{}
	for q, a := range raw {
		switch v := a.(type) {
		case string:
			out[q] = v
		case []any:
			parts := make([]string, 0, len(v))
			for _, p := range v {
				parts = append(parts, fmt.Sprint(p))
			}
			out[q] = strings.Join(parts, ", ")
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// toolTracker folds a tool's result, which arrives in a later message, into
// the item its call created.
type toolTracker struct {
	emit  func(chat.Item)
	calls map[string]chat.Item
	// Answers given before the call itself has been seen: the question can
	// be put to the user ahead of the message carrying its call.
	pendingAnswers map[string]map[string]string
}

func newToolTracker(emit func(chat.Item)) *toolTracker {
	return &toolTracker{emit: emit, calls: map[string]chat.Item{}, pendingAnswers: map[string]map[string]string{}}
}

func (t *toolTracker) started(block jsonObj, agentID string) {
	id := str(block["id"])
	if id == "" {
		return
	}
	if known, ok := t.calls[id]; ok && known.Status != "running" {
		return
	}
	name := str(block["name"])
	if name == "" {
		name = "tool"
	}
	item := chat.Item{
		Kind:      "tool",
		ID:        id,
		Name:      name,
		Summary:   toolSummary(name, block["input"]),
		Input:     block["input"],
		Status:    "running",
		Streaming: true,
		AgentID:   agentID,
	}
	if known, ok := t.calls[id]; ok && item.AgentID == "" {
		item.AgentID = known.AgentID
	}
	if answers := t.pendingAnswers[id]; answers != nil {
		delete(t.pendingAnswers, id)
		item.Answers = answers
	}
	t.calls[id] = item
	t.emit(item)
}

func (t *toolTracker) answered(id string, answers map[string]string) {
	call, ok := t.calls[id]
	if !ok {
		t.pendingAnswers[id] = answers
		return
	}
	call.Answers = answers
	t.calls[id] = call
	t.emit(call)
}

// finished records a result. structured is the tool's own structured output,
// when the agent sends it alongside the text the model sees.
func (t *toolTracker) finished(block jsonObj, structured any) {
	id := str(block["tool_use_id"])
	call, ok := t.calls[id]
	if !ok {
		return
	}
	text := resultText(block["content"])
	if call.AgentID == "" && (call.Name == "Task" || call.Name == "Agent") {
		if m := resultAgentRE.FindStringSubmatch(text); m != nil {
			call.AgentID = m[1]
		}
	}
	call.Status = "done"
	if isTrue(block["is_error"]) {
		call.Status = "error"
	}
	call.Streaming = false
	call.Result = clip(agentResult(text), maxResultChars)
	call.Images = chatimage.FromContent(arr(block["content"]))
	if diff := unifiedDiff(structured); diff != "" {
		call.Diff = diff
	} else if diff := createdDiff(call.Name, call.Input, structured); diff != "" {
		call.Diff = diff
	}
	if call.Answers == nil {
		call.Answers = toAnswers(structured)
	}
	t.calls[id] = call
	t.emit(call)
}

// agent tags a call with the id of the sub-agent it started: what its own
// conversation is filed under, and what its own calls are tagged with.
func (t *toolTracker) agent(id, agentID string) {
	call, ok := t.calls[id]
	if !ok || call.AgentID == agentID {
		return
	}
	call.AgentID = agentID
	t.calls[id] = call
	t.emit(call)
}

func (t *toolTracker) agentOf(id string) string {
	return t.calls[id].AgentID
}

func (t *toolTracker) running() bool {
	for _, c := range t.calls {
		if c.Status == "running" {
			return true
		}
	}
	return false
}

// stopAll ends calls a turn left behind: one with no result was cut off, not
// still running.
func (t *toolTracker) stopAll() {
	for id, c := range t.calls {
		if c.Status != "running" {
			continue
		}
		c.Status = "done"
		c.Streaming = false
		t.calls[id] = c
		t.emit(c)
	}
}

// Not everything recorded under the user's role was typed by the user: the
// agent's harness files its own notes there too, each wrapped in a tag.
var harnessTags = map[string]struct{}{
	"agent-message": {}, "bash-input": {}, "bash-stderr": {}, "bash-stdout": {},
	"command-args": {}, "command-message": {}, "command-name": {},
	"cross-session-message": {}, "fork-boilerplate": {}, "local-command-caveat": {},
	"local-command-stderr": {}, "local-command-stdout": {}, "mcp-polling-update": {},
	"mcp-resource-update": {}, "system-reminder": {}, "task-notification": {},
	"teammate-message": {}, "user-memory-input": {}, "user-prompt-submit-hook": {},
}

// Notes the harness writes as plain sentences rather than in a tag. Matched
// on how they begin, lowercased.
var harnessProse = []string{
	"<channel source=",
	"a message arrived from ",
	"another claude session sent a message",
	"no response requested.",
	"caveat: the messages below were generated by the user while running local commands",
	"stop hook feedback:",
}

const (
	interruptedPrefix  = "[request interrupted"
	compactContinuePfx = "this session is being continued from a previous conversation"
)

var (
	agentMessageRE = regexp.MustCompile(`<agent-message\b[^>]*>([\s\S]*?)</agent-message>`)
	harnessTagRE   = regexp.MustCompile(`^\s*<([a-z][a-z0-9-]*)(?:[\s>]|$)`)
	quotedRE       = regexp.MustCompile(`"([^"]+)"`)
	agentSummaryRE = regexp.MustCompile(`(?i)^agent\b`)
	commandWordRE  = regexp.MustCompile(`(?i)command`)
)

// agentReport is a sub-agent's report back to the session, without the
// harness's framing. ok is false when text isn't one.
func agentReport(text string) (string, bool) {
	m := agentMessageRE.FindStringSubmatch(text)
	if m == nil {
		return "", false
	}
	body := m[1]
	if start := strings.Index(body, reportPreambleEnd); start >= 0 {
		body = body[start+len(reportPreambleEnd):]
	}
	// The harness indents every line of the report.
	lines := strings.Split(body, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimPrefix(l, "  ")
	}
	return strings.TrimSpace(strings.Join(lines, "\n")), true
}

func harnessTag(text string) string {
	m := harnessTagRE.FindStringSubmatch(text)
	if m == nil {
		return ""
	}
	if _, ok := harnessTags[m[1]]; ok {
		return m[1]
	}
	return ""
}

func field(xml, tag string) string {
	open, end := "<"+tag+">", "</"+tag+">"
	i := strings.Index(xml, open)
	if i < 0 {
		return ""
	}
	rest := xml[i+len(open):]
	j := strings.Index(rest, end)
	if j < 0 {
		return ""
	}
	return strings.TrimSpace(rest[:j])
}

// summarised is the divider where the agent summarised what came before.
const summarised = "Earlier conversation summarised"

// summarisedText is the divider with the conversation's size on each side.
func summarisedText(before, after int) string {
	if before <= 0 {
		return summarised
	}
	if after <= 0 {
		return summarised + " · " + thousands(before) + " tokens"
	}
	return summarised + " · " + thousands(before) + " → " + thousands(after) + " tokens"
}

// userText is what a piece of text recorded under the user's role really is.
type userText struct {
	kind string // user | notice | report | task-notification
	text string
	// The note that everything above was summarised.
	summarised bool
}

func classifyUserText(text string) (userText, bool) {
	if strings.TrimSpace(text) == "" {
		return userText{}, false
	}
	if report, ok := agentReport(text); ok {
		if report == "" {
			return userText{}, false
		}
		return userText{kind: "report", text: report}, true
	}
	tag := harnessTag(text)
	switch tag {
	case "task-notification":
		return userText{kind: "task-notification"}, true
	case "command-name", "command-message", "command-args":
		// A slash command the user ran is stored as tags around its name
		// and arguments; shown as what they typed.
		name := field(text, "command-name")
		if name == "" {
			return userText{}, false
		}
		if !strings.HasPrefix(name, "/") {
			name = "/" + name
		}
		if args := field(text, "command-args"); args != "" {
			name += " " + args
		}
		return userText{kind: "user", text: name}, true
	case "":
	default:
		return userText{}, false
	}
	head := strings.TrimLeft(text, " \t\r\n")
	if len(head) > 200 {
		head = head[:200]
	}
	head = strings.ToLower(head)
	if strings.HasPrefix(head, interruptedPrefix) {
		return userText{kind: "notice", text: "Stopped."}, true
	}
	// What a compacted conversation resumes from: a summary written for the
	// agent, pages long.
	if strings.HasPrefix(head, compactContinuePfx) {
		return userText{kind: "notice", text: summarised, summarised: true}, true
	}
	for _, p := range harnessProse {
		if strings.HasPrefix(head, p) {
			return userText{}, false
		}
	}
	return userText{kind: "user", text: text}, true
}

// taskItemFromNotification is the harness's record that a background task
// ended, as the timeline entry for it. Live, the same thing arrives as its
// own event; this is how it appears when a conversation is read back.
func taskItemFromNotification(text, id string) (chat.Item, bool) {
	taskID := field(text, "task-id")
	if taskID == "" {
		return chat.Item{}, false
	}
	summary := field(text, "summary")
	rememberOutputFile(taskID, field(text, "output-file"))
	kind := "other"
	if agentSummaryRE.MatchString(summary) {
		kind = "agent"
	} else if commandWordRE.MatchString(summary) {
		kind = "command"
	}
	// The task's own name is the quoted part of the summary.
	desc := summary
	if m := quotedRE.FindStringSubmatch(summary); m != nil {
		desc = m[1]
	}
	status := "stopped"
	switch field(text, "status") {
	case "failed":
		status = "failed"
	case "completed":
		status = "completed"
	}
	return chat.Item{Kind: "task", ID: id, TaskID: taskID, TaskKind: kind, Text: desc, Status: status}, true
}

// fenced shows output as-is, in a block the text itself can't break out of.
func fenced(text string) string {
	longest := 2
	run := 0
	for _, r := range text {
		if r == '`' {
			run++
			if run > longest {
				longest = run
			}
		} else {
			run = 0
		}
	}
	ticks := strings.Repeat("`", longest+1)
	return ticks + "\n" + strings.TrimSpace(text) + "\n" + ticks
}

// thousands formats n with comma separators.
func thousands(n int) string {
	s := fmt.Sprint(n)
	neg := strings.HasPrefix(s, "-")
	if neg {
		s = s[1:]
	}
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	if neg {
		return "-" + b.String()
	}
	return b.String()
}
