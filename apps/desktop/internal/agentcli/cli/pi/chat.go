// Package pi drives the Pi coding agent's chat headless: `pi --mode rpc`
// speaks newline-delimited JSON on stdio (commands with an id and a type,
// then a response with that id, and a stream of events).
package pi

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

const (
	bin          = "pi"
	resultKept   = 20_000
	stderrKept   = 2_000
	startTimeout = 30 * time.Second
	callTimeout  = 60 * time.Second
)

var thinkingLevels = []string{"off", "minimal", "low", "medium", "high", "xhigh"}

var errStopped = errors.New("The agent stopped.")

type provider struct{}

// New returns Pi's chat provider.
func New() core.ChatProvider { return provider{} }

type model struct {
	id, provider, label string
	reasoning           bool
	contextWindow       int
}

type connection struct {
	host core.ChatHost
	cmd  *exec.Cmd

	writeMu sync.Mutex
	stdin   io.WriteCloser

	mu            sync.Mutex
	closed        bool
	closing       bool
	working       bool
	seq           int
	itemSeq       int
	pending       map[string]chan response
	tools         map[string]chat.Item
	waiting       map[chan struct{}]struct{}
	activeText    *chat.Item
	activeThink   *chat.Item
	compactID     string
	contextWindow int
	lastUsed      int
	models        []model
	stderr        strings.Builder
}

type response struct {
	data map[string]any
	err  error
}

func (provider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	path, ok := core.LookPath([]string{bin})
	if !ok {
		return nil, errors.New(acp.ErrNotInstalled)
	}
	args := []string{"--mode", "rpc"}
	if opts.ResumeID != "" {
		if _, err := os.Stat(opts.ResumeID); err == nil {
			args = append(args, "--session", opts.ResumeID)
		}
	}
	if s := strings.TrimSpace(opts.Instructions); s != "" {
		args = append(args, "--append-system-prompt", s)
	}
	if opts.ReadOnly {
		args = append(args, "--tools", "read,grep,find,ls")
	}
	cmd := exec.Command(path, args...)
	if opts.Cwd != "" {
		cmd.Dir = opts.Cwd
	}
	cmd.Env = append(os.Environ(), "CLICOLOR=0", "GIT_TERMINAL_PROMPT=0")
	if opts.SessionID != "" {
		cmd.Env = append(cmd.Env, "QTERM_SESSION_ID="+opts.SessionID)
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	c := &connection{
		host: host, cmd: cmd, stdin: stdin,
		pending: map[string]chan response{},
		tools:   map[string]chat.Item{},
		waiting: map[chan struct{}]struct{}{},
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	go c.readStderr(stderr)
	go c.readStdout(stdout)
	go func() {
		_ = cmd.Wait()
		c.ended()
	}()

	if err := c.open(opts); err != nil {
		c.Close()
		return nil, openFailure(err)
	}
	return c, nil
}

// openFailure turns a missing key or login into the sign-in error the chat
// view offers a fix for.
func openFailure(err error) error {
	msg := strings.ToLower(err.Error())
	for _, hint := range []string{"api key", "apikey", "api_key", "unauthorized", "authentication", "not logged in", "401"} {
		if strings.Contains(msg, hint) {
			return errors.New(acp.ErrSignIn)
		}
	}
	return err
}

func (c *connection) open(opts core.ChatStartOptions) error {
	state, err := c.request("get_state", nil, startTimeout)
	if err != nil {
		return err
	}
	if file := str(state["sessionFile"]); file != "" {
		c.host.SetResumeID(file)
	} else if id := str(state["sessionId"]); id != "" {
		c.host.SetResumeID(id)
	}
	m := record(state["model"])
	if n, ok := num(m["contextWindow"]); ok {
		c.mu.Lock()
		c.contextWindow = n
		c.mu.Unlock()
	}
	c.host.SetMeta(core.ChatMeta{Model: str(m["id"]), EffortInUse: str(state["thinkingLevel"])})
	if opts.Model != "" {
		_ = c.SetModel(opts.Model)
	}
	if opts.Effort != "" {
		_ = c.SetEffort(opts.Effort)
	}
	return nil
}

func (c *connection) readStderr(r io.Reader) {
	buf := make([]byte, 4096)
	for {
		n, err := r.Read(buf)
		if n > 0 {
			c.mu.Lock()
			c.stderr.Write(buf[:n])
			if c.stderr.Len() > stderrKept*2 {
				s := c.stderr.String()
				c.stderr.Reset()
				c.stderr.WriteString(s[len(s)-stderrKept:])
			}
			c.mu.Unlock()
		}
		if err != nil {
			return
		}
	}
}

func (c *connection) readStdout(r io.Reader) {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var ev map[string]any
		if json.Unmarshal([]byte(line), &ev) != nil {
			continue // diagnostics, not events
		}
		c.handle(ev)
	}
}

func (c *connection) write(payload map[string]any) {
	c.mu.Lock()
	closed := c.closed
	c.mu.Unlock()
	if closed {
		return
	}
	b, err := json.Marshal(payload)
	if err != nil {
		return
	}
	c.writeMu.Lock()
	_, _ = c.stdin.Write(append(b, '\n'))
	c.writeMu.Unlock()
}

func (c *connection) request(kind string, extra map[string]any, timeout time.Duration) (map[string]any, error) {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return nil, errStopped
	}
	c.seq++
	id := fmt.Sprintf("req-%d", c.seq)
	ch := make(chan response, 1)
	c.pending[id] = ch
	c.mu.Unlock()

	payload := map[string]any{"id": id, "type": kind}
	for k, v := range extra {
		payload[k] = v
	}
	c.write(payload)
	select {
	case res := <-ch:
		return res.data, res.err
	case <-time.After(timeout):
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
		return nil, fmt.Errorf("the agent didn't answer %s", kind)
	}
}

func (c *connection) nextID(prefix string) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.itemSeq++
	return fmt.Sprintf("pi-%s-%d", prefix, c.itemSeq)
}

func (c *connection) notice(tone, text string) {
	c.host.UpsertItem(chat.Item{Kind: "notice", ID: "pi:" + uuid.NewString()[:8], Tone: tone, Text: text})
}

func (c *connection) setWorking(on bool) {
	c.mu.Lock()
	c.working = on
	c.mu.Unlock()
	c.host.SetWorking(on)
}

func (c *connection) abortWaiting() {
	c.mu.Lock()
	for ch := range c.waiting {
		close(ch)
	}
	c.waiting = map[chan struct{}]struct{}{}
	c.mu.Unlock()
}

func (c *connection) handle(ev map[string]any) {
	switch str(ev["type"]) {
	case "response":
		id := str(ev["id"])
		c.mu.Lock()
		ch := c.pending[id]
		delete(c.pending, id)
		c.mu.Unlock()
		if ch == nil {
			return
		}
		if ev["success"] == false {
			msg := str(ev["error"])
			if msg == "" {
				msg = "The agent couldn't do that."
			}
			ch <- response{err: errors.New(msg)}
			return
		}
		ch <- response{data: record(ev["data"])}
	case "agent_start":
		c.setWorking(true)
	case "agent_end":
		c.mu.Lock()
		c.activeText, c.activeThink = nil, nil
		c.mu.Unlock()
		c.abortWaiting()
		c.setWorking(false)
	case "message_update":
		c.onMessageUpdate(record(ev["assistantMessageEvent"]))
	case "message_end":
		c.onMessageEnd(record(ev["message"]))
	case "tool_execution_start":
		c.onToolStart(ev)
	case "tool_execution_update":
		id := str(ev["toolCallId"])
		out := contentText(ev["partialResult"])
		c.mu.Lock()
		item, ok := c.tools[id]
		if ok && out != "" {
			item.Result = tail(out)
			c.tools[id] = item
		}
		c.mu.Unlock()
		if ok && out != "" {
			c.host.UpsertItem(item)
		}
	case "tool_execution_end":
		c.onToolEnd(ev)
	case "auto_compaction_start":
		id := "pi-compact:" + uuid.NewString()[:6]
		c.mu.Lock()
		c.compactID = id
		c.mu.Unlock()
		c.host.UpsertItem(chat.Item{Kind: "notice", ID: id, Tone: "info", Text: "Summarising earlier parts of the conversation…", Streaming: true})
	case "auto_compaction_end":
		c.mu.Lock()
		id := c.compactID
		c.compactID = ""
		c.mu.Unlock()
		if id != "" {
			c.host.UpsertItem(chat.Item{Kind: "notice", ID: id, Tone: "info", Text: "Earlier parts of the conversation were summarised to make room."})
		}
	case "extension_ui_request":
		go c.onUIRequest(ev)
	}
}

func (c *connection) onMessageUpdate(sub map[string]any) {
	switch str(sub["type"]) {
	case "text_start":
		id := c.nextID("msg")
		c.mu.Lock()
		c.activeText = &chat.Item{Kind: "assistant", ID: id}
		c.mu.Unlock()
	case "text_delta":
		delta := str(sub["delta"])
		if delta == "" {
			return
		}
		c.mu.Lock()
		if c.activeText == nil {
			c.itemSeq++
			c.activeText = &chat.Item{Kind: "assistant", ID: fmt.Sprintf("pi-msg-%d", c.itemSeq)}
		}
		c.activeText.Text += delta
		item := *c.activeText
		c.mu.Unlock()
		c.host.UpsertItem(item)
	case "thinking_start":
		id := c.nextID("think")
		c.mu.Lock()
		c.activeThink = &chat.Item{Kind: "thinking", ID: id}
		c.mu.Unlock()
	case "thinking_delta":
		delta := str(sub["delta"])
		if delta == "" {
			return
		}
		c.mu.Lock()
		if c.activeThink == nil {
			c.itemSeq++
			c.activeThink = &chat.Item{Kind: "thinking", ID: fmt.Sprintf("pi-think-%d", c.itemSeq)}
		}
		c.activeThink.Text += delta
		item := *c.activeThink
		c.mu.Unlock()
		c.host.UpsertItem(item)
	case "error":
		msg := str(record(sub["error"])["errorMessage"])
		if msg == "" {
			msg = str(sub["reason"])
		}
		if msg != "" {
			c.notice("error", msg)
		}
	}
}

func (c *connection) onMessageEnd(msg map[string]any) {
	c.mu.Lock()
	c.activeText, c.activeThink = nil, nil
	window := c.contextWindow
	c.mu.Unlock()
	if str(msg["role"]) != "assistant" {
		return
	}
	usage := record(msg["usage"])
	total, ok := num(usage["totalTokens"])
	if !ok {
		in, _ := num(usage["input"])
		cache, _ := num(usage["cacheRead"])
		out, _ := num(usage["output"])
		total = in + cache + out
	}
	if total > 0 && window > 0 {
		c.mu.Lock()
		c.lastUsed = total
		c.mu.Unlock()
		c.host.SetContext(total, window)
	}
	if str(msg["stopReason"]) == "error" {
		if e := str(msg["errorMessage"]); e != "" {
			c.notice("error", e)
		}
	}
}

func (c *connection) onToolStart(ev map[string]any) {
	id := str(ev["toolCallId"])
	if id == "" {
		id = c.nextID("tool")
	}
	name := toolName(str(ev["toolName"]))
	args := record(ev["args"])
	item := chat.Item{Kind: "tool", ID: id, Name: name, Summary: summarize(name, args), Input: args, Status: "running"}
	c.mu.Lock()
	c.activeText, c.activeThink = nil, nil
	c.tools[id] = item
	c.mu.Unlock()
	c.host.UpsertItem(item)
}

func (c *connection) onToolEnd(ev map[string]any) {
	id := str(ev["toolCallId"])
	c.mu.Lock()
	prev, ok := c.tools[id]
	c.mu.Unlock()
	if !ok {
		prev = chat.Item{Kind: "tool", Name: toolName(str(ev["toolName"])), Input: map[string]any{}}
	}
	if id == "" {
		id = c.nextID("tool")
	}
	item := prev
	item.ID = id
	item.Status = "done"
	if ev["isError"] == true {
		item.Status = "error"
	}
	if out := contentText(ev["result"]); out != "" {
		item.Result = tail(out)
	}
	c.mu.Lock()
	c.tools[id] = item
	c.mu.Unlock()
	c.host.UpsertItem(item)
}

// onUIRequest answers the agent's confirm and select prompts through the
// chat view's approval card.
func (c *connection) onUIRequest(ev map[string]any) {
	id := str(ev["id"])
	if id == "" {
		return
	}
	cancel := func() { c.write(map[string]any{"type": "extension_ui_response", "id": id, "cancelled": true}) }
	abort := make(chan struct{})
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.waiting[abort] = struct{}{}
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.waiting, abort)
		c.mu.Unlock()
	}()
	aborted := func() bool {
		select {
		case <-abort:
			return true
		default:
			return false
		}
	}

	title := str(ev["title"])
	switch str(ev["method"]) {
	case "confirm":
		if title == "" {
			title = "Confirm action"
		}
		res, err := c.host.RequestApproval(core.ChatApproval{
			ID: "pi-ui-" + id, ToolName: "Pi", Title: title, Reason: str(ev["message"]),
			Input: map[string]any{},
		}, abort)
		if err != nil || aborted() {
			cancel()
			return
		}
		ok := res.Decision == "allow" || res.Decision == "allow-always"
		c.write(map[string]any{"type": "extension_ui_response", "id": id, "confirmed": ok})
	case "select":
		if title == "" {
			title = "The agent has a question"
		}
		q := core.ChatQuestion{Question: title}
		for _, o := range list(ev["options"]) {
			q.Options = append(q.Options, core.ChatQuestionOption{Label: fmt.Sprint(o)})
		}
		res, err := c.host.RequestApproval(core.ChatApproval{
			ID: "pi-ui-" + id, ToolName: "AskUserQuestion", Title: title,
			Input: map[string]any{"questions": []core.ChatQuestion{q}}, Questions: []core.ChatQuestion{q},
		}, abort)
		answer := ""
		if err == nil && res.Decision == "answer" {
			answer = res.Answers[q.Question]
		}
		if answer == "" || aborted() {
			cancel()
			return
		}
		c.write(map[string]any{"type": "extension_ui_response", "id": id, "value": answer})
	default:
		cancel()
	}
}

func (c *connection) ended() {
	c.mu.Lock()
	closing := c.closing
	c.closed = true
	c.working = false
	pending := c.pending
	c.pending = map[string]chan response{}
	errText := strings.TrimSpace(c.stderr.String())
	c.mu.Unlock()
	c.abortWaiting()
	for _, ch := range pending {
		ch <- response{err: errStopped}
	}
	c.host.SetWorking(false)
	msg := ""
	if !closing {
		msg = errText
		if len(msg) > stderrKept {
			msg = msg[len(msg)-stderrKept:]
		}
		if msg == "" {
			msg = "The agent stopped unexpectedly."
		}
	}
	c.host.Closed(msg)
}

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	var pics []map[string]any
	dropped := false
	for _, img := range images {
		if img.MediaType == "application/pdf" {
			dropped = true
			continue
		}
		pics = append(pics, map[string]any{"type": "image", "data": img.Data, "mimeType": img.MediaType})
	}
	if dropped {
		c.notice("info", "This agent can't read PDFs sent this way, so the PDF was left out.")
	}
	extra := map[string]any{"message": text}
	if len(pics) > 0 {
		extra["images"] = pics
	}
	c.mu.Lock()
	working := c.working
	c.mu.Unlock()
	if interruptCurrent && working {
		go func() {
			if _, err := c.request("steer", extra, callTimeout); err != nil {
				c.notice("error", err.Error())
			}
		}()
		return
	}
	c.setWorking(true)
	go func() {
		if _, err := c.request("prompt", extra, callTimeout); err != nil {
			c.setWorking(false)
			c.notice("error", err.Error())
		}
	}()
}

// CanSteer: a message sent mid-turn joins the turn in progress.
func (c *connection) CanSteer() bool { return true }

// MidTurnChanges: mode, model and thinking level all apply mid-turn.
func (c *connection) MidTurnChanges() core.ChatMidTurnChanges {
	return core.ChatMidTurnChanges{PermissionMode: true, Model: true, Effort: true}
}

// AcceptsAttachment: images only.
func (c *connection) AcceptsAttachment(mediaType string) bool {
	return strings.HasPrefix(mediaType, "image/")
}

func (c *connection) Interrupt() error {
	_, _ = c.request("abort", nil, callTimeout)
	return nil
}

// SetPermissionMode only records the mode: the agent asks through its own
// prompts, whatever the mode.
func (c *connection) SetPermissionMode(mode string) error {
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return nil
}

func (c *connection) syncModels() []model {
	res, err := c.request("get_available_models", nil, callTimeout)
	c.mu.Lock()
	defer c.mu.Unlock()
	if err != nil {
		return c.models
	}
	var out []model
	for _, raw := range list(res["models"]) {
		m := record(raw)
		id := str(m["id"])
		if id == "" {
			continue
		}
		label := str(m["name"])
		if label == "" {
			label = id
		}
		window, _ := num(m["contextWindow"])
		out = append(out, model{id: id, provider: str(m["provider"]), label: label, reasoning: m["reasoning"] == true, contextWindow: window})
	}
	c.models = out
	return out
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	out := []core.ChatModel{}
	for _, m := range c.syncModels() {
		cm := core.ChatModel{ID: m.id, Label: m.label, Description: m.provider}
		if m.reasoning {
			cm.Efforts = thinkingLevels
		}
		out = append(out, cm)
	}
	return out, nil
}

func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	res, err := c.request("get_commands", nil, callTimeout)
	if err != nil {
		return []core.ChatCommand{}, nil
	}
	out := []core.ChatCommand{}
	for _, raw := range list(res["commands"]) {
		cmd := record(raw)
		name := strings.TrimPrefix(str(cmd["name"]), "/")
		if name == "" {
			continue
		}
		out = append(out, core.ChatCommand{Name: name, Description: str(cmd["description"])})
	}
	return out, nil
}

func (c *connection) SetModel(id string) error {
	c.mu.Lock()
	known := c.models
	c.mu.Unlock()
	if len(known) == 0 {
		known = c.syncModels()
	}
	provider, modelID := "", ""
	for _, m := range known {
		if m.id == id || m.provider+"/"+m.id == id {
			provider, modelID = m.provider, m.id
			break
		}
	}
	if modelID == "" {
		if p, rest, ok := strings.Cut(id, "/"); ok && p != "" {
			provider, modelID = p, rest
		} else {
			return fmt.Errorf("unknown model: %s", id)
		}
	}
	data, err := c.request("set_model", map[string]any{"provider": provider, "modelId": modelID}, callTimeout)
	if err != nil {
		return err
	}
	if n, ok := num(data["contextWindow"]); ok {
		c.mu.Lock()
		c.contextWindow = n
		c.mu.Unlock()
	}
	shown := str(data["id"])
	if shown == "" {
		shown = modelID
	}
	c.host.SetMeta(core.ChatMeta{Model: shown})
	return nil
}

func (c *connection) SetEffort(effort string) error {
	if effort == "" {
		effort = "medium"
	}
	if _, err := c.request("set_thinking_level", map[string]any{"level": effort}, callTimeout); err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{EffortInUse: effort})
	return nil
}

// ReadContext splits the window into what the conversation uses and what's free.
func (c *connection) ReadContext() (*chat.ContextBreakdown, error) {
	c.mu.Lock()
	used, max := c.lastUsed, c.contextWindow
	c.mu.Unlock()
	if used <= 0 || max <= 0 {
		return nil, nil
	}
	rows := []chat.ContextRow{{Label: "Conversation so far", Tokens: used, Kind: "used"}}
	if free := max - used; free > 0 {
		rows = append(rows, chat.ContextRow{Label: "Free space", Tokens: free, Kind: "free"})
	}
	return &chat.ContextBreakdown{Used: used, Max: max, Rows: rows}, nil
}

func (c *connection) Close() {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closing = true
	c.closed = true
	c.mu.Unlock()
	c.abortWaiting()
	_ = c.stdin.Close()
	if c.cmd.Process != nil {
		_ = c.cmd.Process.Signal(os.Interrupt)
		go func(p *os.Process) {
			time.Sleep(2 * time.Second)
			_ = p.Kill()
		}(c.cmd.Process)
	}
}
