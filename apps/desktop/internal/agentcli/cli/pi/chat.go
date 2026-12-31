// Package pi is the chat view for Pi, which speaks a protocol of its own:
// newline-delimited JSON over `pi --mode rpc`.
package pi

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

// Bin is Pi's command.
const Bin = "pi"

// A read-only chat is started with only the tools that look.
const readOnlyTools = "read,grep,find,ls"

const defaultEffort = "medium"

var thinkingLevels = []string{"off", "minimal", "low", "medium", "high", "xhigh"}

// signInRE matches the ways Pi, or the model's provider through it, says it
// has no working login.
var signInRE = regexp.MustCompile(`(?i)api.?key|unauthorized|authentication|not logged in|\b401\b`)

type provider struct{}

// NewChat returns Pi's chat provider.
func NewChat() core.ChatProvider { return provider{} }

// WithoutAppTools implements core.ToollessChat: Pi takes no MCP servers.
func (provider) WithoutAppTools() {}

// PermissionModes: it has no approvals. Whatever it is told, it runs without
// asking.
func (provider) PermissionModes() []string { return []string{chat.ModeFullAccess} }

func (provider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	bin, ok := core.LookPath([]string{Bin})
	if !ok {
		return nil, fmt.Errorf("Pi isn’t installed or isn’t on your PATH.")
	}
	c := newConnection(host)
	r, err := openRPC(bin, launchArgs(opts), opts.Cwd, opts.SessionID, c.onEvent, c.onExit)
	if err != nil {
		return nil, err
	}
	c.rpc = r
	if err := c.open(opts); err != nil {
		c.Close()
		return nil, err
	}
	return c, nil
}

func launchArgs(opts core.ChatStartOptions) []string {
	args := []string{"--mode", "rpc"}
	if opts.Probe {
		args = append(args, "--no-session")
	} else if opts.ResumeID != "" {
		if _, err := os.Stat(opts.ResumeID); err == nil {
			args = append(args, "--session", opts.ResumeID)
		}
	}
	if text := strings.TrimSpace(opts.Instructions); text != "" {
		args = append(args, "--append-system-prompt", text)
	}
	if opts.ReadOnly {
		args = append(args, "--tools", readOnlyTools)
	}
	return args
}

type model struct {
	id, provider, label string
	reasoning           bool
}

type caller interface {
	request(kind string, extra map[string]any) (map[string]any, error)
	send(msg map[string]any) error
	close()
}

type connection struct {
	rpc  caller
	host core.ChatHost

	mu            sync.Mutex
	closing       bool
	working       bool
	seq           int
	idPrefix      string
	streaming     *chat.Item // the message or thought being written
	tools         map[string]chat.Item
	compactID     string
	contextWindow int
	contextUsed   int
	models        []model
	waiting       map[chan struct{}]struct{}
}

func newConnection(host core.ChatHost) *connection {
	return &connection{
		host: host, idPrefix: "pi-" + uuid.NewString()[:8],
		tools: map[string]chat.Item{}, waiting: map[chan struct{}]struct{}{},
	}
}

func (c *connection) open(opts core.ChatStartOptions) error {
	state, err := c.rpc.request("get_state", nil)
	if err != nil {
		return err
	}
	file := str(state["sessionFile"])
	if file == "" {
		file = str(state["sessionId"])
	}
	if file != "" {
		c.host.SetResumeID(file)
	}
	current := rec(state["model"])
	c.mu.Lock()
	c.contextWindow = num(current["contextWindow"])
	c.mu.Unlock()
	c.host.SetMeta(core.ChatMeta{Model: str(current["id"]), EffortInUse: str(state["thinkingLevel"])})
	// A choice Pi turns down leaves its own in place, and says so.
	if opts.Model != "" {
		if err := c.SetModel(opts.Model); err != nil {
			c.notice("error", "Couldn’t switch models.\n"+err.Error())
		}
	}
	if opts.Effort != "" {
		_ = c.SetEffort(opts.Effort)
	}
	return nil
}

func (c *connection) nextIDLocked(what string) string {
	c.seq++
	return c.idPrefix + ":" + what + ":" + strconv.Itoa(c.seq)
}

func (c *connection) notice(tone, text string) {
	c.mu.Lock()
	id := c.nextIDLocked("notice")
	c.mu.Unlock()
	item := chat.Item{Kind: "notice", ID: id, Tone: tone, Text: text}
	if tone == "error" && signInRE.MatchString(text) {
		item.Fixes = []chat.Fix{{Kind: "sign-in"}}
	}
	c.host.UpsertItem(item)
}

func (c *connection) setWorking(working bool) {
	c.mu.Lock()
	c.working = working
	c.mu.Unlock()
	c.host.SetWorking(working)
}

func (c *connection) onEvent(event map[string]any) {
	switch str(event["type"]) {
	case "agent_start":
		c.setWorking(true)
	case "agent_end":
		c.endStream()
		c.abortWaiting()
		c.setWorking(false)
	case "message_update":
		c.onMessageUpdate(rec(event["assistantMessageEvent"]))
	case "message_end":
		c.endStream()
		c.onMessageEnd(rec(event["message"]))
	case "tool_execution_start", "tool_execution_update", "tool_execution_end":
		c.onTool(event)
	case "auto_compaction_start", "compaction_start":
		core.SetChatCompacting(c.host, true)
		c.mu.Lock()
		if c.compactID != "" {
			c.mu.Unlock()
			return
		}
		c.compactID = c.nextIDLocked("compact")
		id := c.compactID
		c.mu.Unlock()
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: id, Tone: "info", Streaming: true,
			Text: "Summarizing earlier parts of the conversation…",
		})
	case "auto_compaction_end", "compaction_end":
		core.SetChatCompacting(c.host, false)
		c.mu.Lock()
		id := c.compactID
		c.compactID = ""
		c.mu.Unlock()
		if id != "" {
			c.host.UpsertItem(chat.Item{
				Kind: "notice", ID: id, Tone: "info", Summarised: true,
				Text: "Earlier parts of the conversation were summarized to make room.",
			})
		}
	case "extension_ui_request":
		go c.answerUI(event)
	}
}

func (c *connection) endStream() {
	c.mu.Lock()
	c.streaming = nil
	c.mu.Unlock()
}

func (c *connection) onMessageUpdate(event map[string]any) {
	switch kind := str(event["type"]); kind {
	case "text_start", "thinking_start":
		c.endStream()
	case "text_delta":
		c.stream("assistant", str(event["delta"]))
	case "thinking_delta":
		c.stream("thinking", str(event["delta"]))
	case "error":
		text := str(rec(event["error"])["errorMessage"])
		if text == "" {
			text = str(event["reason"])
		}
		if text != "" && text != "aborted" {
			c.notice("error", text)
		}
	}
}

func (c *connection) stream(kind, delta string) {
	if delta == "" {
		return
	}
	c.mu.Lock()
	if c.streaming == nil || c.streaming.Kind != kind {
		c.streaming = &chat.Item{Kind: kind, ID: c.nextIDLocked(kind)}
	}
	c.streaming.Text += delta
	item := *c.streaming
	c.mu.Unlock()
	c.host.UpsertItem(item)
}

func (c *connection) onMessageEnd(msg map[string]any) {
	if str(msg["role"]) != "assistant" {
		return
	}
	usage := rec(msg["usage"])
	used := num(usage["totalTokens"])
	if used == 0 {
		used = num(usage["input"]) + num(usage["cacheRead"]) + num(usage["output"])
	}
	c.mu.Lock()
	window := c.contextWindow
	if used > 0 {
		c.contextUsed = used
	}
	c.mu.Unlock()
	if used > 0 && window > 0 {
		c.host.SetContext(used, window)
	}
	if text := str(msg["errorMessage"]); str(msg["stopReason"]) == "error" && text != "" {
		c.notice("error", text)
	}
}

func (c *connection) onTool(event map[string]any) {
	c.endStream()
	id := str(event["toolCallId"])
	if id == "" {
		return
	}
	c.mu.Lock()
	item, known := c.tools[id]
	if !known {
		item = toolItem(id, str(event["toolName"]), rec(event["args"]), "running")
	}
	switch str(event["type"]) {
	case "tool_execution_update":
		if text := contentText(event["partialResult"]); text != "" {
			item.Result = tail(text)
		}
	case "tool_execution_end":
		item.Status = "done"
		if event["isError"] == true {
			item.Status = "error"
		}
		if text := contentText(event["result"]); text != "" {
			item.Result = tail(text)
		}
		if imgs := chatimage.FromContent(contentBlocks(event["result"])); len(imgs) > 0 {
			item.Images = imgs
		}
	}
	c.tools[id] = item
	if item.Status != "running" {
		delete(c.tools, id)
	}
	c.mu.Unlock()
	c.host.UpsertItem(item)
}

// answerUI puts a question one of Pi's extensions asks to the user.
func (c *connection) answerUI(event map[string]any) {
	id := str(event["id"])
	if id == "" {
		return
	}
	switch str(event["method"]) {
	case "notify", "setStatus", "setWidget", "setTitle", "set_editor_text":
		// Drawing for its own terminal; nothing waits on an answer.
		return
	}
	reply := map[string]any{"type": "extension_ui_response", "id": id}
	defer func() { _ = c.rpc.send(reply) }()

	title := str(event["title"])
	switch str(event["method"]) {
	case "confirm":
		res, ok := c.ask(confirmApproval(id, event))
		if !ok {
			reply["cancelled"] = true
			return
		}
		reply["confirmed"] = res.Decision == "allow" || res.Decision == "allow-always"
	case "select":
		if title == "" {
			title = "The agent has a question"
		}
		q := core.ChatQuestion{Question: title}
		for _, o := range arr(event["options"]) {
			q.Options = append(q.Options, core.ChatQuestionOption{Label: fmt.Sprint(o)})
		}
		res, ok := c.ask(core.ChatApproval{ID: id, ToolName: "AskUserQuestion", Title: title, Questions: []core.ChatQuestion{q}})
		if answer := res.Answers[title]; ok && res.Decision == "answer" && answer != "" {
			reply["value"] = answer
			return
		}
		reply["cancelled"] = true
	default:
		reply["cancelled"] = true
	}
}

// confirmApproval is a yes or no one of Pi's extensions asks for: its title,
// its message as the reason, and every other field it came with.
func confirmApproval(id string, event map[string]any) core.ChatApproval {
	out := core.ChatApproval{ID: id, ToolName: "Pi", Title: str(event["title"]), Reason: str(event["message"])}
	if out.Title == "" {
		out.Title = "Confirm action"
	}
	input := map[string]any{}
	for key, value := range event {
		switch key {
		case "id", "type", "method", "title", "message":
		default:
			if value != nil {
				input[key] = value
			}
		}
	}
	if len(input) > 0 {
		out.Input = input
	}
	return out
}

func (c *connection) ask(req core.ChatApproval) (core.ChatApprovalResponse, bool) {
	abort := make(chan struct{})
	c.mu.Lock()
	c.waiting[abort] = struct{}{}
	c.mu.Unlock()
	res, err := c.host.RequestApproval(req, abort)
	c.mu.Lock()
	_, live := c.waiting[abort]
	delete(c.waiting, abort)
	c.mu.Unlock()
	return res, live && err == nil
}

func (c *connection) abortWaiting() {
	c.mu.Lock()
	defer c.mu.Unlock()
	for ch := range c.waiting {
		close(ch)
		delete(c.waiting, ch)
	}
}

func (c *connection) onExit(stderr string) {
	c.abortWaiting()
	// Closed first: it says why the turn under way is over.
	defer c.setWorking(false)
	c.mu.Lock()
	closing := c.closing
	c.mu.Unlock()
	switch {
	case closing:
		c.host.Closed("")
	case stderr != "":
		c.host.Closed(stderr)
	default:
		c.host.Closed("The agent stopped unexpectedly.")
	}
}

// ── core.ChatConnection ─────────────────────────────────────────────────────

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	msg := map[string]any{"message": text}
	pictures := []any{}
	for _, img := range images {
		if c.AcceptsAttachment(img.MediaType) {
			pictures = append(pictures, map[string]any{"type": "image", "data": img.Data, "mimeType": img.MediaType})
		}
	}
	if len(pictures) < len(images) {
		c.notice("info", "This agent can’t read PDFs sent this way, so they were left out.")
	}
	if len(pictures) > 0 {
		msg["images"] = pictures
	}
	c.mu.Lock()
	kind := "prompt"
	if c.working {
		kind = "follow_up"
		if interruptCurrent {
			kind = "steer"
		}
	}
	c.mu.Unlock()
	if kind == "prompt" {
		c.setWorking(true)
	}
	go func() {
		if _, err := c.rpc.request(kind, msg); err != nil {
			if err != errStopped {
				c.notice("error", "Couldn’t send that to the agent.\n"+err.Error())
			}
			if kind == "prompt" {
				c.setWorking(false)
			}
		}
	}()
}

// CanSteer implements core.ChatSteerer.
func (c *connection) CanSteer() bool { return true }

// MidTurnChanges implements core.ChatMidTurnChanger: Pi takes its model and
// thinking level at any time.
func (c *connection) MidTurnChanges() chat.MidTurnChanges {
	return chat.MidTurnChanges{PermissionMode: true, Model: true, Effort: true}
}

// ReadContext: Pi says how full the conversation is, not with what.
func (c *connection) ReadContext() (*chat.ContextBreakdown, error) {
	c.mu.Lock()
	used, size := c.contextUsed, c.contextWindow
	c.mu.Unlock()
	return core.ContextFill(used, size), nil
}

// AcceptsAttachment implements core.ChatAttachments.
func (c *connection) AcceptsAttachment(mediaType string) bool {
	return mediaType != chat.MediaTypePDF
}

func (c *connection) Interrupt() error {
	c.abortWaiting()
	_, err := c.rpc.request("abort", nil)
	return err
}

// SetPermissionMode only records the choice: Pi runs its tools without asking.
func (c *connection) SetPermissionMode(mode string) error {
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return nil
}

func (c *connection) loadModels() ([]model, error) {
	res, err := c.rpc.request("get_available_models", nil)
	if err != nil {
		return nil, err
	}
	var out []model
	for _, raw := range arr(res["models"]) {
		m := rec(raw)
		id := str(m["id"])
		if id == "" {
			continue
		}
		label := str(m["name"])
		if label == "" {
			label = id
		}
		out = append(out, model{id: id, provider: str(m["provider"]), label: label, reasoning: m["reasoning"] == true})
	}
	c.mu.Lock()
	c.models = out
	c.mu.Unlock()
	return out, nil
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	list, err := c.loadModels()
	if err != nil {
		return nil, err
	}
	out := make([]core.ChatModel, 0, len(list))
	for _, m := range list {
		item := core.ChatModel{ID: m.id, Label: m.label, Description: m.provider}
		if m.reasoning {
			item.Efforts = thinkingLevels
		}
		out = append(out, item)
	}
	return out, nil
}

func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	res, err := c.rpc.request("get_commands", nil)
	if err != nil {
		return nil, err
	}
	var out []core.ChatCommand
	for _, raw := range arr(res["commands"]) {
		cmd := rec(raw)
		if name := strings.TrimPrefix(str(cmd["name"]), "/"); name != "" {
			out = append(out, core.ChatCommand{Name: name, Description: str(cmd["description"])})
		}
	}
	return out, nil
}

// SetModel takes a model's id, or provider/id where two providers share one.
func (c *connection) SetModel(id string) error {
	c.mu.Lock()
	list := c.models
	c.mu.Unlock()
	if len(list) == 0 {
		var err error
		if list, err = c.loadModels(); err != nil {
			return err
		}
	}
	var pick model
	for _, m := range list {
		if m.id == id || m.provider+"/"+m.id == id {
			pick = m
			break
		}
	}
	if pick.id == "" {
		if prov, mid, ok := strings.Cut(id, "/"); ok && prov != "" && mid != "" {
			pick = model{provider: prov, id: mid}
		} else {
			return fmt.Errorf("Unknown model: %s", id)
		}
	}
	res, err := c.rpc.request("set_model", map[string]any{"provider": pick.provider, "modelId": pick.id})
	if err != nil {
		return err
	}
	if window := num(res["contextWindow"]); window > 0 {
		c.mu.Lock()
		c.contextWindow = window
		c.mu.Unlock()
	}
	c.host.SetMeta(core.ChatMeta{Model: pick.id})
	return nil
}

func (c *connection) SetEffort(effort string) error {
	if effort == "" {
		effort = defaultEffort
	}
	if _, err := c.rpc.request("set_thinking_level", map[string]any{"level": effort}); err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{EffortInUse: effort})
	return nil
}

func (c *connection) Close() {
	c.mu.Lock()
	c.closing = true
	c.mu.Unlock()
	c.abortWaiting()
	c.rpc.close()
}
