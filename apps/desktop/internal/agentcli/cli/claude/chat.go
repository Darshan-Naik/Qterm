package claude

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat view for Claude sessions: the user's own `claude` run headless in its
// streaming JSON mode instead of as its TUI in a terminal. Chat and CLI view
// share its login, its settings and its transcripts, so a conversation
// started in one resumes in the other by session id.
//
// Over stdio the CLI speaks newline-delimited JSON both ways: it streams the
// conversation out and takes user messages in, and either side can send a
// control_request the other answers with a control_response (permission
// prompts come in this way; model, mode and interrupt go out this way).

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true, Fork: true}
}

func (adapter) Chat() core.ChatProvider { return chatProvider{} }

type chatProvider struct{}

const (
	// How long the agent may take to come up and answer its handshake. It
	// connects every MCP server and loads every plugin first.
	startTimeout = 90 * time.Second
	// How long a control request (model, mode, context…) may go unanswered.
	controlTimeout = 30 * time.Second
	// A turn with no output for this long, and nothing it could be waiting
	// on, is treated as stuck.
	stallAfter = 15 * time.Minute
	stallCheck = 30 * time.Second
	// Streamed text is pushed to the host at most this often per block; the
	// first piece goes out at once so the reply appears without delay.
	deltaFlush = 50 * time.Millisecond
	// Grace before a closed agent that hasn't exited is killed.
	killGrace = 3 * time.Second
	// How long a blocked auto-mode call waits for the user's answer (seconds).
	blockedAskTimeoutS = 24 * 60 * 60
	// Callback ids registered on initialize: a call the auto-mode check
	// blocked, and every call before it runs.
	hookBlockedDenied = "blocked-denied"
	hookBeforeTool    = "before-tool"
)

// Permission modes as the agent names them.
var toAgentMode = map[string]string{
	chat.ModeAsk:         "default",
	chat.ModeAcceptEdits: "acceptEdits",
	chat.ModePlan:        "plan",
	chat.ModeAuto:        "auto",
	chat.ModeFullAccess:  "bypassPermissions",
}

func fromAgentMode(mode string) string {
	switch mode {
	case "acceptEdits":
		return chat.ModeAcceptEdits
	case "plan":
		return chat.ModePlan
	case "auto":
		return chat.ModeAuto
	case "bypassPermissions":
		return chat.ModeFullAccess
	default:
		return chat.ModeAsk
	}
}

// The ways a missing or expired login is reported: this package's own
// wording for it, and the CLI's.
var signInNeeded = regexp.MustCompile(`(?i)isn’t signed in|couldn’t sign in|authentication_failed|not logged in|run /login|invalid api key|oauth token.*expired|\b401\b`)

// resolveBinary finds the user's own `claude`: the version, and the login,
// the CLI view uses. PATH first, then where its installers put it.
func resolveBinary() (string, bool) {
	if p, ok := core.LookPath([]string{"claude"}); ok {
		return p, true
	}
	home := core.UserHomeDir()
	for _, p := range []string{
		filepath.Join(home, ".local", "bin", "claude"),
		filepath.Join(home, ".claude", "local", "claude"),
		"/opt/homebrew/bin/claude",
		"/usr/local/bin/claude",
	} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() && st.Mode()&0o111 != 0 {
			return p, true
		}
	}
	return "", false
}

// savedEffort is the effort the user saved as their default, if any: what a
// chat runs at until the agent itself reports one.
func savedEffort() string {
	b, err := os.ReadFile(settingsJSON())
	if err != nil {
		return ""
	}
	var s struct {
		EffortLevel string `json:"effortLevel"`
	}
	_ = json.Unmarshal(b, &s)
	return s.EffortLevel
}

// disallowedTools is every tool of the agent's own this chat goes without.
func disallowedTools(opts core.ChatStartOptions) []string {
	out := slices.Clone(opts.DisallowedTools)
	if opts.ReadOnly {
		out = append(out, core.EditTools...)
	}
	return out
}

// chatArgs are the flags for one conversation.
func chatArgs(opts core.ChatStartOptions, resume bool, withMCP bool) []string {
	mode := toAgentMode[chat.NormalizePermissionMode(opts.PermissionMode)]
	args := []string{
		"--output-format", "stream-json", "--verbose", "--input-format", "stream-json",
		// Ask for a readable summary of the agent's reasoning; by default it
		// is withheld and thinking arrives empty.
		"--thinking=adaptive", "--thinking-display=summarized",
		// Permission prompts come to us over stdio instead of a TUI.
		"--permission-prompt-tool=stdio",
		"--permission-mode=" + mode,
		// Lets the session be switched into full access later. It grants
		// nothing by itself: the mode still has to be chosen.
		"--allow-dangerously-skip-permissions",
		// Text arrives as it is written, not a message at a time.
		"--include-partial-messages",
	}
	// "default" can't be passed as is; it is applied once the agent is up,
	// since leaving it out here means the settings' model instead.
	if opts.Model != "" && opts.Model != "default" {
		args = append(args, "--model="+opts.Model)
	}
	if opts.Effort != "" {
		args = append(args, "--effort="+opts.Effort)
	}
	if resume {
		args = append(args, "--resume="+opts.ResumeID)
	}
	for _, dir := range opts.ReadDirs {
		args = append(args, "--add-dir="+dir)
	}
	if without := disallowedTools(opts); len(without) > 0 {
		args = append(args, "--disallowedTools="+strings.Join(without, ","))
	}
	// Read only when the agent starts. Wins over what the user saved with
	// /autocompact.
	settings := map[string]any{}
	if opts.AutoCompactWindow > 0 {
		settings["autoCompactWindow"] = opts.AutoCompactWindow
	}
	if opts.Boosts.Speed == fastSpeed {
		settings["fastMode"] = true
	}
	if opts.Boosts.Ultracode {
		settings["ultracode"] = true
	}
	if len(settings) > 0 {
		raw, _ := json.Marshal(settings)
		args = append(args, "--settings="+string(raw))
	}
	// MCP servers go in the handshake rather than on the command line, where
	// their env (tokens) would be readable by other processes.
	if withMCP {
		args = append(args, "--await-initialize")
		// Connected, the app's own tools are never asked about.
		if pluginInstalled() {
			args = append(args, "--allowedTools=mcp__"+core.PluginName)
		}
	}
	return args
}

// mcpConfig turns the app's MCP servers (ACP shape: name/command/args and an
// env list) into the agent's config map. One the plugin of an earlier version
// already provides is left out so its tools aren't listed twice.
func mcpConfig(servers []map[string]any, pluginLoaded bool) map[string]any {
	out := map[string]any{}
	for _, s := range servers {
		name := strings.TrimSpace(str(s["name"]))
		command := str(s["command"])
		if name == "" || command == "" {
			continue
		}
		if pluginLoaded && name == core.PluginName {
			continue
		}
		args := []string{}
		switch a := s["args"].(type) {
		case []string:
			args = append(args, a...)
		case []any:
			for _, v := range a {
				args = append(args, fmt.Sprint(v))
			}
		}
		env := map[string]string{}
		switch e := s["env"].(type) {
		case []any:
			for _, v := range e {
				kv := rec(v)
				if k := str(kv["name"]); k != "" {
					env[k] = fmt.Sprint(kv["value"])
				}
			}
		case []map[string]any:
			for _, kv := range e {
				if k := str(kv["name"]); k != "" {
					env[k] = fmt.Sprint(kv["value"])
				}
			}
		case map[string]any:
			for k, v := range e {
				env[k] = fmt.Sprint(v)
			}
		}
		out[name] = map[string]any{"type": "stdio", "command": command, "args": args, "env": env}
	}
	return out
}

func chatEnv(sessionID string) []string {
	set := map[string]string{
		"QTERM_SESSION_ID": sessionID,
		// Session state events tell us when the agent goes idle without a
		// turn result (a slash command that makes no request).
		"CLAUDE_CODE_SDK_READS_SESSION_STATE": "1",
		// Snapshots files before the agent edits them, so a rewind can put
		// them back.
		"CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING": "true",
		"CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS":   "5000",
	}
	out := make([]string, 0, len(os.Environ())+len(set))
	for _, kv := range os.Environ() {
		k, _, _ := strings.Cut(kv, "=")
		if _, ok := set[k]; ok {
			continue
		}
		out = append(out, kv)
	}
	for k, v := range set {
		out = append(out, k+"="+v)
	}
	return out
}

func (chatProvider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	bin, ok := resolveBinary()
	if !ok {
		return nil, errors.New(acp.ErrNotInstalled)
	}
	opts.PermissionMode = chat.NormalizePermissionMode(opts.PermissionMode)
	// Only resume a conversation the agent actually has on disk: a stale id
	// would fail the whole start.
	resume := opts.ResumeID != "" && transcriptPath(opts.Cwd, opts.ResumeID) != ""
	servers := mcpConfig(opts.MCPServers, installedEverywhere())
	if opts.SideChat || opts.Probe {
		servers = nil
	}

	cmd := exec.Command(bin, chatArgs(opts, resume, len(servers) > 0)...)
	cmd.Dir = opts.Cwd
	cmd.Env = opts.Env.Apply(chatEnv(opts.SessionID))
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	c := newConnection(opts, host)
	c.cmd = cmd
	c.stdin = stdin
	c.write = c.writeStdin
	cmd.Stderr = &c.stderr
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	go c.readLoop(stdout)
	go func() {
		err := cmd.Wait()
		detail := ""
		if err != nil {
			detail = err.Error()
		}
		c.onExit(detail)
	}()

	init := initPayload(opts, servers)
	resp, err := c.request("initialize", init, startTimeout)
	if err != nil {
		c.closing.Store(true)
		c.kill()
		return nil, startFailure(err, c.stderr.String())
	}
	c.live.Store(true)
	c.started(resp)
	return c, nil
}

func startFailure(err error, stderr string) error {
	detail := strings.TrimSpace(stderr)
	if signInNeeded.MatchString(err.Error()) || signInNeeded.MatchString(detail) {
		return errors.New(acp.ErrSignIn)
	}
	if detail != "" {
		return fmt.Errorf("%s\n%s", err.Error(), clip(detail, 600))
	}
	return err
}

// tail keeps the end of what the agent printed to stderr, so a process that
// dies can say why.
type tail struct {
	mu  sync.Mutex
	buf []byte
}

const tailMax = 4096

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > tailMax {
		t.buf = append(t.buf[:0], t.buf[len(t.buf)-tailMax:]...)
	}
	t.mu.Unlock()
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.buf)
}

type controlResult struct {
	value jsonObj
	err   error
}

// gate is one pending approval: closed when the answer is no longer wanted.
type gate struct {
	ch   chan struct{}
	once sync.Once
	// interrupted is set when the user stopped the turn, as opposed to the
	// agent withdrawing the question itself.
	interrupted atomic.Bool
}

// abort withdraws the question; the first reason given is the one kept.
func (g *gate) abort(interrupted bool) {
	g.once.Do(func() {
		g.interrupted.Store(interrupted)
		close(g.ch)
	})
}

type connection struct {
	host core.ChatHost
	opts core.ChatStartOptions

	cmd     *exec.Cmd
	stdin   io.WriteCloser
	stderr  tail
	writeMu sync.Mutex
	write   func([]byte) error

	nextID  atomic.Int64
	pendMu  sync.Mutex
	pending map[string]chan controlResult

	closing atomic.Bool
	exited  atomic.Bool
	// live is set once the handshake succeeded; a start that failed is
	// reported by StartChat's error, not as a closed chat.
	live     atomic.Bool
	exitOnce sync.Once
	done     chan struct{}

	gateMu sync.Mutex
	gates  map[string]*gate

	// One-time retry grants the user allowed after a classifier block.
	grantedMu sync.Mutex
	granted   map[string]struct{}

	// Everything below is conversation state, touched by the reader and by
	// the timers and approvals it starts.
	mu        sync.Mutex
	tools     *toolTracker
	boosts    chat.Boosts
	slowSaid  bool // that a turn wasn't fast after all
	sessionID string
	working   bool
	lastLine  time.Time
	// Streamed text is assembled per content block: "<messageId>:<index>".
	streamMsg string
	streamed  map[string]bool
	blocks    map[string]*streamBlock
	flushing  *time.Timer
	// Counters that give notices stable ids: one "retrying" line per turn,
	// one line per compaction, one limit notice per turn. They count
	// from this connection's start, so its own mark goes in the id: a chat
	// restarted in place still shows the lines of the one before.
	run           string
	turn          int
	compactions   int
	compacting    string // the line of the summarising under way, if any
	limits        limitNotices
	failureShown  bool
	taskInfo      map[string]chat.BackgroundTask
	agentTypes    map[string]string
	usageByTask   map[string]*chat.TaskUsage
	taskByTool    map[string]string
	running       []chat.BackgroundTask
	models        []jsonObj
	modelByActual map[string]string
	commands      []core.ChatCommand
	model         string
	stall         *time.Ticker
	gauge         contextGauge
}

type streamBlock struct {
	kind    string // assistant | thinking
	id      string
	text    strings.Builder
	emitted bool
	dirty   bool
}

func newConnection(opts core.ChatStartOptions, host core.ChatHost) *connection {
	c := &connection{
		host:          host,
		opts:          opts,
		boosts:        opts.Boosts,
		run:           uuid.NewString()[:8],
		pending:       map[string]chan controlResult{},
		done:          make(chan struct{}),
		gates:         map[string]*gate{},
		granted:       map[string]struct{}{},
		streamed:      map[string]bool{},
		blocks:        map[string]*streamBlock{},
		taskInfo:      map[string]chat.BackgroundTask{},
		agentTypes:    map[string]string{},
		usageByTask:   map[string]*chat.TaskUsage{},
		taskByTool:    map[string]string{},
		modelByActual: map[string]string{},
		lastLine:      time.Now(),
	}
	c.tools = newToolTracker(host.UpsertItem)
	return c
}

func (c *connection) writeStdin(b []byte) error {
	if c.exited.Load() {
		return errors.New("The agent stopped.")
	}
	_, err := c.stdin.Write(b)
	return err
}

func (c *connection) send(msg any) error {
	b, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return c.write(append(b, '\n'))
}

// request sends a control request and waits for its answer. Never call it
// from the reader goroutine: the answer arrives there.
func (c *connection) request(subtype string, fields map[string]any, timeout time.Duration) (jsonObj, error) {
	if c.exited.Load() {
		return nil, errors.New("The agent stopped.")
	}
	id := "req_" + itoa64(c.nextID.Add(1))
	body := map[string]any{"subtype": subtype}
	for k, v := range fields {
		body[k] = v
	}
	ch := make(chan controlResult, 1)
	c.pendMu.Lock()
	c.pending[id] = ch
	c.pendMu.Unlock()
	drop := func() {
		c.pendMu.Lock()
		delete(c.pending, id)
		c.pendMu.Unlock()
	}
	if err := c.send(map[string]any{"type": "control_request", "request_id": id, "request": body}); err != nil {
		drop()
		return nil, err
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case res := <-ch:
		return res.value, res.err
	case <-timer.C:
		drop()
		return nil, fmt.Errorf("The agent didn’t answer (%s).", subtype)
	case <-c.done:
		drop()
		return nil, errors.New("The agent stopped.")
	}
}

func itoa64(n int64) string { return strconv.FormatInt(n, 10) }

func (c *connection) readLoop(stdout io.Reader) {
	r := bufio.NewReaderSize(stdout, 256*1024)
	for {
		line, err := r.ReadBytes('\n')
		if len(line) > 0 {
			c.handleLine(line)
		}
		if err != nil {
			return
		}
	}
}

// handleLine routes one line of the agent's output.
func (c *connection) handleLine(line []byte) {
	var msg jsonObj
	if json.Unmarshal(line, &msg) != nil || msg == nil {
		return
	}
	switch str(msg["type"]) {
	case "control_response":
		resp := rec(msg["response"])
		c.pendMu.Lock()
		ch := c.pending[str(resp["request_id"])]
		delete(c.pending, str(resp["request_id"]))
		c.pendMu.Unlock()
		if ch == nil {
			return
		}
		if str(resp["subtype"]) == "error" {
			ch <- controlResult{err: errors.New(str(resp["error"]))}
			return
		}
		ch <- controlResult{value: rec(resp["response"])}
		return
	case "control_request":
		c.touch()
		c.answerRequest(str(msg["request_id"]), rec(msg["request"]))
		return
	case "control_cancel_request":
		c.gateMu.Lock()
		g := c.gates[str(msg["request_id"])]
		c.gateMu.Unlock()
		if g != nil {
			g.abort(false)
		}
		return
	case "keep_alive":
		c.touch()
		return
	}
	c.mu.Lock()
	c.lastLine = time.Now()
	c.handle(msg)
	c.mu.Unlock()
}

func (c *connection) touch() {
	c.mu.Lock()
	c.lastLine = time.Now()
	c.mu.Unlock()
}

// started takes in the handshake: what the agent offers, and what it runs.
func (c *connection) started(resp jsonObj) {
	c.mu.Lock()
	c.models = nil
	for _, m := range arr(resp["models"]) {
		model := rec(m)
		if str(model["value"]) == "" {
			continue
		}
		c.models = append(c.models, model)
		// The agent reports the model it runs by its full name; the picker
		// lists models by the names they are selected with.
		if actual := str(model["resolvedModel"]); actual != "" {
			if _, seen := c.modelByActual[actual]; !seen {
				c.modelByActual[actual] = str(model["value"])
			}
		}
	}
	if c.commands == nil {
		c.commands = toCommands(resp["commands"])
	}
	commands := append([]core.ChatCommand(nil), c.commands...)
	c.stall = time.NewTicker(stallCheck)
	stall := c.stall
	c.mu.Unlock()

	if len(commands) > 0 {
		c.host.SetCommands(commands)
	}
	// The agent only says what effort it runs at once a turn starts; until
	// then, the user's saved default is the best answer there is.
	if effort := savedEffort(); effort != "" && c.opts.Effort == "" {
		c.host.SetMeta(core.ChatMeta{EffortInUse: effort})
	}
	go c.watchStall(stall)
	go func() {
		// Leaving the model out at launch runs the `model` from the user's
		// settings, which can differ from the picker's default row. Asking
		// for the default once the agent is up gets that row's model.
		if c.opts.Model == "default" {
			_, _ = c.request("set_model", nil, controlTimeout)
		}
		c.refreshContext()
	}()
}

func toCommands(v any) []core.ChatCommand {
	out := []core.ChatCommand{}
	for _, raw := range arr(v) {
		cmd := rec(raw)
		name := str(cmd["name"])
		if name == "" {
			continue
		}
		out = append(out, core.ChatCommand{
			Name:         name,
			Description:  str(cmd["description"]),
			ArgumentHint: str(cmd["argumentHint"]),
		})
	}
	return out
}

// refreshContext asks how full the conversation is: once the agent is up,
// at each turn's start and end, on going idle, after a summary and when the
// model changes. Never on the reader goroutine.
func (c *connection) refreshContext() {
	seq := c.gauge.next()
	usage, err := c.request("get_context_usage", map[string]any{"detail": "summary"}, controlTimeout)
	if err != nil {
		return
	}
	if max := intOf(usage["maxTokens"]); max > 0 {
		c.applyContext(intOf(usage["totalTokens"]), max, seq)
	}
	// The model it runs, known before the first turn: with none chosen that
	// is the settings' model, which the picker can't guess.
	if model := str(usage["model"]); model != "" {
		c.reportModel(c.pickerModel(model))
	}
}

// refreshTitle checks Claude's transcript for an `ai-title` or `custom-title`
// written at the end of a turn, polling briefly since the title write can land
// slightly after the result message.
func (c *connection) refreshTitle() {
	read := func() bool {
		if c.closing.Load() || c.exited.Load() {
			return true
		}
		c.mu.Lock()
		resumeID := c.sessionID
		if resumeID == "" {
			resumeID = c.opts.ResumeID
		}
		c.mu.Unlock()
		path := transcriptPath(c.opts.Cwd, resumeID)
		if path == "" {
			return false
		}
		title, _ := core.LastTranscriptTitleFromJSONL(path)
		if title == "" {
			return false
		}
		core.SetChatTitle(c.host, title)
		return true
	}
	if read() {
		return
	}
	select {
	case <-c.done:
		return
	case <-time.After(1500 * time.Millisecond):
		read()
	}
}

// reportModel tells the host the model in use when it changed.
func (c *connection) reportModel(model string) {
	c.mu.Lock()
	same := c.model == model
	c.model = model
	c.mu.Unlock()
	if !same {
		c.host.SetMeta(core.ChatMeta{Model: model})
	}
}

func (c *connection) pickerModel(actual string) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	if id, ok := c.modelByActual[actual]; ok {
		return id
	}
	return actual
}

func (c *connection) watchStall(t *time.Ticker) {
	defer t.Stop()
	for {
		select {
		case <-c.done:
			return
		case <-t.C:
		}
		c.mu.Lock()
		stuck := c.working && time.Since(c.lastLine) > stallAfter && !c.tools.running()
		if stuck {
			c.lastLine = time.Now()
		}
		c.mu.Unlock()
		if !stuck || c.waitingOnUser() {
			continue
		}
		_ = c.Interrupt()
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: "stall:" + itoa64(time.Now().UnixMilli()), Tone: "error",
			Text: "The agent stopped responding, so the turn was ended.",
		})
	}
}

func (c *connection) waitingOnUser() bool {
	c.gateMu.Lock()
	defer c.gateMu.Unlock()
	return len(c.gates) > 0
}

// abortApprovals withdraws every question still waiting on the user.
func (c *connection) abortApprovals(interrupted bool) {
	c.gateMu.Lock()
	gates := make([]*gate, 0, len(c.gates))
	for _, g := range c.gates {
		gates = append(gates, g)
	}
	c.gateMu.Unlock()
	for _, g := range gates {
		g.abort(interrupted)
	}
}

func (c *connection) onExit(detail string) {
	c.exitOnce.Do(func() {
		c.exited.Store(true)
		close(c.done)
		c.pendMu.Lock()
		for id, ch := range c.pending {
			ch <- controlResult{err: errors.New("The agent stopped.")}
			delete(c.pending, id)
		}
		c.pendMu.Unlock()
		c.abortApprovals(false)
		c.mu.Lock()
		c.endStreams()
		c.tools.stopAll()
		if c.flushing != nil {
			c.flushing.Stop()
		}
		c.working = false
		c.mu.Unlock()
		if !c.live.Load() {
			return
		}
		// Closed first: it says why the turn under way is over.
		defer c.host.SetWorking(false)
		msg := ""
		if !c.closing.Load() {
			stderr := strings.TrimSpace(c.stderr.String())
			switch {
			case signInNeeded.MatchString(stderr):
				msg = acp.ErrSignIn
			case stderr != "":
				msg = clip(stderr, 1200)
			case detail != "":
				msg = "The agent stopped unexpectedly (" + detail + ")."
			default:
				msg = "The agent stopped unexpectedly."
			}
		}
		c.host.Closed(msg)
	})
}

func (c *connection) kill() {
	if c.stdin != nil {
		_ = c.stdin.Close()
	}
	if c.cmd == nil || c.cmd.Process == nil {
		return
	}
	_ = c.cmd.Process.Signal(syscall.SIGTERM)
	go func() {
		select {
		case <-c.done:
		case <-time.After(killGrace):
			_ = c.cmd.Process.Kill()
		}
	}()
}

// ── ChatConnection ──────────────────────────────────────────────────────────

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	c.SendRecorded(text, images, interruptCurrent, "")
}

// MidTurnChanges: the control channel applies all three to a running turn.
func (c *connection) MidTurnChanges() chat.MidTurnChanges {
	return chat.MidTurnChanges{PermissionMode: true, Model: true, Effort: true}
}

// CanSteer: a message sent mid-turn joins the turn under way.
func (c *connection) CanSteer() bool { return true }

// SendRecorded sends a message the agent records under uuid (when given),
// which is what a later rewind or fork finds it by.
func (c *connection) SendRecorded(text string, images []core.ChatImage, interruptCurrent bool, uuid string) {
	c.mu.Lock()
	c.working = true
	c.lastLine = time.Now()
	c.mu.Unlock()
	c.host.SetWorking(true)
	msg := map[string]any{
		"type":               "user",
		"message":            map[string]any{"role": "user", "content": userContent(text, images)},
		"parent_tool_use_id": nil,
	}
	// Taken at the agent's next opportunity in the current turn (between
	// two steps) rather than after it. The agent's own "now" aborts the turn
	// to get to the message, which reads as it stopping.
	if interruptCurrent {
		msg["priority"] = "next"
	}
	if uuid != "" {
		msg["uuid"] = uuid
	}
	if err := c.send(msg); err != nil && !c.exited.Load() {
		c.host.UpsertItem(chat.Item{
			Kind: "notice", ID: "send:" + itoa64(time.Now().UnixMilli()), Tone: "error",
			Text: "Couldn’t send that to the agent.\n" + err.Error(),
		})
	}
}

// userContent puts images ahead of the text that refers to them.
func userContent(text string, images []core.ChatImage) any {
	if len(images) == 0 {
		return text
	}
	blocks := make([]any, 0, len(images)+1)
	for _, img := range images {
		kind := "image"
		if img.MediaType == "application/pdf" {
			kind = "document"
		}
		blocks = append(blocks, map[string]any{
			"type":   kind,
			"source": map[string]any{"type": "base64", "media_type": img.MediaType, "data": img.Data},
		})
	}
	return append(blocks, map[string]any{"type": "text", "text": text})
}

func (c *connection) Interrupt() error {
	_, err := c.InterruptCancelQueued()
	return err
}

// InterruptCancelQueued stops the turn. A message steered into it the agent
// hasn't read yet would otherwise survive the stop and run straight after
// it; stop means "wait for me", so it is dropped and its id handed back.
func (c *connection) InterruptCancelQueued() ([]string, error) {
	c.abortApprovals(true)
	resp, err := c.request("interrupt", map[string]any{"cancel_queued": true}, controlTimeout)
	c.mu.Lock()
	c.endStreams()
	c.mu.Unlock()
	var dropped []string
	for _, v := range arr(resp["cancelled"]) {
		if id := str(v); id != "" {
			dropped = append(dropped, id)
		}
	}
	return dropped, err
}

func (c *connection) SetPermissionMode(mode string) error {
	mode = chat.NormalizePermissionMode(mode)
	if _, err := c.request("set_permission_mode", map[string]any{"mode": toAgentMode[mode]}, controlTimeout); err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return nil
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	c.mu.Lock()
	models := append([]jsonObj(nil), c.models...)
	c.mu.Unlock()
	// The first entry is "the default", named as such rather than as the
	// model it is. Show it under that model's name, and drop the separate
	// entry for the same model so it isn't listed twice.
	var def, namesake jsonObj
	for _, m := range models {
		if str(m["value"]) == "default" {
			def = m
			break
		}
	}
	if def != nil {
		for _, m := range models {
			if str(m["value"]) != "default" && str(m["resolvedModel"]) != "" &&
				str(m["resolvedModel"]) == str(def["resolvedModel"]) {
				namesake = m
				break
			}
		}
	}
	// Older versions don't say which models have auto mode.
	saysAuto := slices.ContainsFunc(models, func(m jsonObj) bool { return isTrue(m["supportsAutoMode"]) })
	out := make([]core.ChatModel, 0, len(models))
	for _, m := range models {
		if namesake != nil && str(m["value"]) == str(namesake["value"]) {
			continue
		}
		label := str(m["displayName"])
		if str(m["value"]) == "default" && namesake != nil {
			label = str(namesake["displayName"])
		}
		if label == "" {
			label = str(m["value"])
		}
		efforts := []string{}
		if isTrue(m["supportsEffort"]) {
			for _, e := range arr(m["supportedEffortLevels"]) {
				if s := str(e); s != "" {
					efforts = append(efforts, s)
				}
			}
		}
		out = append(out, core.ChatModel{
			ID: str(m["value"]), Label: label, Description: str(m["description"]), Efforts: efforts,
			Speeds: speedsOf(m), NoAuto: saysAuto && !isTrue(m["supportsAutoMode"]),
			// Not said in the list. The models that take it are the ones with this
			// level, which is what it ran at when it was a level itself.
			Ultracode: slices.Contains(efforts, "xhigh"),
		})
	}
	return out, nil
}

func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]core.ChatCommand{}, c.commands...), nil
}

func (c *connection) SetModel(model string) error {
	fields := map[string]any{}
	if model != "" && model != "default" {
		fields["model"] = model
	}
	if _, err := c.request("set_model", fields, controlTimeout); err != nil {
		return err
	}
	if model != "" {
		c.host.SetMeta(core.ChatMeta{Model: model})
	}
	// A different model can have a different window (200k against 1M, say).
	c.gauge.forget("")
	go c.refreshContext()
	return nil
}

func (c *connection) SetEffort(effort string) error {
	// Session-scoped: this doesn't write the user's saved default.
	var level any
	if effort != "" {
		level = effort
	}
	settings := map[string]any{"effortLevel": level}
	// A new level turns ultracode off unless it is said along with it.
	if c.boostsOn().Ultracode {
		settings["ultracode"] = true
	}
	if _, err := c.request("apply_flag_settings", map[string]any{"settings": settings}, controlTimeout); err != nil {
		return err
	}
	if effort != "" {
		c.host.SetMeta(core.ChatMeta{EffortInUse: effort})
	}
	return nil
}

// MCPServers lists the agent's MCP servers as it sees them now.
func (c *connection) MCPServers() ([]map[string]any, error) {
	resp, err := c.request("mcp_status", nil, controlTimeout)
	if err != nil {
		return nil, err
	}
	out := []map[string]any{}
	for _, raw := range arr(resp["mcpServers"]) {
		s := rec(raw)
		name := str(s["name"])
		if name == "" {
			continue
		}
		row := map[string]any{"name": name}
		if label := mcpLabel(name); label != "" {
			row["label"] = label
		}
		switch status := str(s["status"]); status {
		case "failed":
			row["status"] = "failed"
			if e := str(s["error"]); e != "" {
				row["detail"] = e
			}
		case "pending":
			row["status"] = "unknown"
			row["detail"] = "Connecting…"
			row["pending"] = true
		case "disabled":
			row["status"] = "unknown"
			row["detail"] = "Turned off for this session."
			row["disabled"] = true
		default:
			row["status"] = status
		}
		out = append(out, row)
	}
	return out, nil
}

// mcpLabel is a server's name as the user knows it: the agent files its
// account's connectors under "claude.ai <Name>" and a plugin's under
// "plugin:<plugin>:<server>".
func mcpLabel(name string) string {
	label := name
	if strings.HasPrefix(name, "claude.ai ") {
		label = strings.TrimPrefix(name, "claude.ai ")
	} else if strings.HasPrefix(name, "plugin:") {
		label = name[strings.LastIndex(name, ":")+1:]
	}
	if label == name {
		return ""
	}
	return label
}

func (c *connection) ReconnectMCP(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return errors.New("Need an MCP server name.")
	}
	_, err := c.request("mcp_reconnect", map[string]any{"serverName": name}, 2*controlTimeout)
	return err
}

// RewindFiles puts the files the agent changed back to how they were when
// the user message uuid was sent, from the snapshots it keeps.
func (c *connection) RewindFiles(uuid string, dryRun bool) (core.ChatFileRewind, error) {
	resp, err := c.request("rewind_files", map[string]any{"user_message_id": uuid, "dry_run": dryRun}, 2*controlTimeout)
	if err != nil {
		return core.ChatFileRewind{}, err
	}
	if resp["canRewind"] == false {
		msg := str(resp["error"])
		if msg == "" {
			msg = "There is no snapshot of the files from then."
		}
		return core.ChatFileRewind{OK: false, Error: msg}, nil
	}
	return core.ChatFileRewind{OK: true, FilesChanged: len(arr(resp["filesChanged"]))}, nil
}

func (c *connection) Close() {
	if !c.closing.CompareAndSwap(false, true) {
		return
	}
	c.abortApprovals(false)
	c.kill()
}
