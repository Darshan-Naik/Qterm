package acp

import (
	"encoding/base64"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

var sessionLostRE = regexp.MustCompile(`(?i)session not found|failed to rebuild agent`)
var signInRE = regexp.MustCompile(`(?i)no browser is available|auth(entication)? required|not (signed|logged) in|unauthenticated|unauthorized|\b401\b`)

func (p *provider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	bin, ok := p.resolveBin()
	if !ok {
		return nil, fmt.Errorf("%s", ErrNotInstalled)
	}
	c := newConnection(p.agent, opts, host)

	if p.agent.Subagents != nil {
		c.children = newChildTracker(p.agent.Subagents, c)
	}
	c.rpc = openJSONRPC(bin, p.agent.Args, opts.Cwd, sessionEnv(p.agent.Env, opts.SessionID), rpcHandlers{
		onNotification: c.onNotification,
		onRequest:      c.onRequest,
		onExit:         c.onExit,
	})
	go c.watchStall()

	if err := c.openSession(); err != nil {
		c.Close()
		return nil, openFailure(err)
	}
	// The user's choices, once the conversation is open. One the agent turns
	// down leaves its own in place, and says so.
	if err := c.applyMode(c.mode()); err != nil {
		c.failed("Couldn’t set the permission mode.", err)
	}
	if opts.Model != "" {
		if err := c.applyModel(opts.Model); err != nil {
			c.failed("Couldn’t switch models.", err)
		}
	}
	if opts.Effort != "" {
		_ = c.applyEffort(opts.Effort)
	}
	if opts.ResumeID != "" {
		go c.refreshTitle()
	}
	return c, nil
}

func newConnection(agent Agent, opts core.ChatStartOptions, host core.ChatHost) *connection {
	c := &connection{
		agent:          agent,
		host:           host,
		opts:           opts,
		permissionMode: opts.PermissionMode,
		waiting:        map[*abortGate]struct{}{},
		lastActivity:   time.Now(),
		done:           make(chan struct{}),
		chain:          make(chan struct{}, 1),
	}
	if c.permissionMode == "" {
		c.permissionMode = chat.ModeAsk
	}
	c.timeline = newTimeline(c.show, false, "acp-"+shortID(6))
	return c
}

// show puts an item on the chat's timeline: a call that started a sub-agent
// with what its child has done folded in.
func (c *connection) show(item chat.Item) {
	if c.children != nil && item.Kind == "tool" && item.Name == agentTool {
		item = c.children.launched(item)
	}
	c.host.UpsertItem(item)
}

// failed says what went wrong, unless the connection itself is what ended.
func (c *connection) failed(what string, err error) {
	if !c.gone() {
		c.notice("error", what+"\n"+err.Error())
	}
}

// sessionEnv adds the app session id, so the agent's hooks and tools know
// which session they run in.
func sessionEnv(base map[string]string, sessionID string) map[string]string {
	env := make(map[string]string, len(base)+1)
	for k, v := range base {
		env[k] = v
	}
	if sessionID != "" {
		env["QTERM_SESSION_ID"] = sessionID
	}
	return env
}

type connection struct {
	agent    Agent
	host     core.ChatHost
	opts     core.ChatStartOptions
	rpc      *jsonRPC
	timeline *timeline
	children *childTracker // nil when the agent's sub-agents can't be followed
	done     chan struct{}
	doneOnce sync.Once
	chain    chan struct{} // one prompt at a time, where the agent can't steer

	// Everything below is conversation state, touched by the reader, by turns
	// and by the app.
	mu              sync.Mutex
	closing         bool
	exited          bool
	sessionID       string
	permissionMode  string
	promptCaps      jsonValue
	modeIDs         []string
	currentModeID   string
	models          []core.ChatModel
	configOptions   []jsonValue
	commands        []core.ChatCommand
	contextUsed     int
	contextMax      int
	canListSessions bool
	titledByAgent   bool
	// Instructions go with the first message of a new conversation, unless
	// the agent took them into its system prompt.
	instrPending bool
	// While an earlier conversation is loaded the agent replays it; the app
	// already shows it.
	replaying bool
	// Prompts sent and not yet answered (more than one while steering).
	turnsOpen int
	// The agent woke up with no prompt open (a background command finished)
	// and is working on its own.
	awake        bool
	lastActivity time.Time
	waiting      map[*abortGate]struct{}
	// Chosen in a turn the agent can't change them in: applied as it ends.
	pendingModel  *string
	pendingEffort *string
}

type abortGate struct {
	ch chan struct{}
}

func (g *abortGate) abort() {
	select {
	case <-g.ch:
	default:
		close(g.ch)
	}
}

// touch notes that the agent is still at it.
func (c *connection) touch() {
	c.mu.Lock()
	c.lastActivity = time.Now()
	c.mu.Unlock()
}

// gone: closed by the app, or the process has exited. What fails after that
// isn't worth a notice each; the exit is reported once.
func (c *connection) gone() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.closing || c.exited
}

func (c *connection) session() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.sessionID
}

func (c *connection) mode() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.permissionMode
}

func (c *connection) openSession() error {
	init, err := c.rpc.request("initialize", initializeParams())
	if err != nil {
		return err
	}
	version := asString(asRecord(init["agentInfo"])["version"])
	if version != "" && c.agent.UnsupportedVersion != nil {
		if why := c.agent.UnsupportedVersion(version); why != "" {
			return fmt.Errorf("%s", why)
		}
	}
	caps := asRecord(init["agentCapabilities"])
	canList := asRecord(caps["sessionCapabilities"])["list"]
	c.mu.Lock()
	c.promptCaps = asRecord(caps["promptCapabilities"])
	c.canListSessions = canList != nil && canList != false
	c.mu.Unlock()
	mcpServers := c.opts.MCPServers
	if mcpServers == nil {
		mcpServers = []map[string]any{}
	}

	openNew := func() (jsonValue, error) {
		instructions := strings.TrimSpace(c.opts.Instructions)
		var meta map[string]any
		if instructions != "" && c.agent.InstructionsMeta != nil {
			meta = c.agent.InstructionsMeta(caps, instructions)
		}
		// Taken into the system prompt, or sent with the first message.
		c.mu.Lock()
		c.instrPending = instructions != "" && meta == nil
		c.mu.Unlock()
		params := map[string]any{"cwd": c.opts.Cwd, "mcpServers": mcpServers}
		if meta != nil {
			params["_meta"] = meta
		}
		opened, err := c.rpc.request("session/new", params)
		if err != nil {
			return nil, err
		}
		id := asString(opened["sessionId"])
		if id == "" {
			return nil, fmt.Errorf("The agent didn’t open a conversation.")
		}
		c.mu.Lock()
		c.sessionID = id
		c.mu.Unlock()
		return opened, nil
	}

	var opened jsonValue
	if c.opts.ResumeID != "" {
		c.mu.Lock()
		c.sessionID = c.opts.ResumeID
		c.mu.Unlock()
		params := map[string]any{
			"sessionId": c.opts.ResumeID, "cwd": c.opts.Cwd, "mcpServers": mcpServers,
		}
		sessionCaps := asRecord(caps["sessionCapabilities"])
		if sessionCaps["resume"] != nil && sessionCaps["resume"] != false {
			opened, err = c.rpc.request("session/resume", params)
		} else if caps["loadSession"] == true {
			c.setReplaying(true)
			opened, err = c.rpc.request("session/load", params)
			c.setReplaying(false)
		} else {
			err = fmt.Errorf("This agent can’t continue an earlier conversation.")
		}
		if err != nil {
			if !sessionLostRE.MatchString(err.Error()) {
				return err
			}
			opened, err = openNew()
			if err != nil {
				return err
			}
			c.notice("info", "The earlier conversation couldn’t be continued, so this is a new one.")
		} else if c.opts.NewInstructions && strings.TrimSpace(c.opts.Instructions) != "" {
			c.mu.Lock()
			c.instrPending = true
			c.mu.Unlock()
		}
	} else {
		opened, err = openNew()
		if err != nil {
			return err
		}
	}
	c.host.SetResumeID(c.session())
	c.readSessionState(opened)
	return nil
}

func (c *connection) setReplaying(on bool) {
	c.mu.Lock()
	c.replaying = on
	c.mu.Unlock()
}

// refreshTitle asks session/list for the agent-generated title when the server
// did not push one via session_info_update.
func (c *connection) refreshTitle() {
	c.mu.Lock()
	sessionID := c.sessionID
	skip := c.closing || c.exited || !c.canListSessions || c.titledByAgent || sessionID == ""
	c.mu.Unlock()
	if skip {
		return
	}
	res, err := c.rpc.request("session/list", map[string]any{"cwd": c.opts.Cwd})
	if err != nil {
		return
	}
	for _, raw := range asArray(res["sessions"]) {
		entry := asRecord(raw)
		if asString(entry["sessionId"]) != sessionID {
			continue
		}
		title := strings.TrimSpace(asString(entry["title"]))
		if title != "" && title != "(untitled)" {
			c.setTitle(title)
		}
		return
	}
}

func (c *connection) setTitle(title string) {
	c.mu.Lock()
	c.titledByAgent = true
	c.mu.Unlock()
	core.SetChatTitle(c.host, title)
}

func (c *connection) readSessionState(opened jsonValue) {
	c.mu.Lock()
	modes := asRecord(opened["modes"])
	c.modeIDs = nil
	for _, mode := range asArray(modes["availableModes"]) {
		if id := asString(asRecord(mode)["id"]); id != "" {
			c.modeIDs = append(c.modeIDs, id)
		}
	}
	c.currentModeID = asString(modes["currentModeId"])
	offered := asRecord(opened["models"])
	c.models = nil
	for _, model := range asArray(offered["availableModels"]) {
		m := asRecord(model)
		id := asString(m["modelId"])
		if id == "" {
			continue
		}
		label := asString(m["name"])
		if label == "" {
			label = id
		}
		c.models = append(c.models, core.ChatModel{
			ID: id, Label: label, Description: asString(m["description"]),
		})
	}
	if arr, ok := opened["configOptions"].([]any); ok {
		c.configOptions = mapRecords(arr)
	}
	if opt := c.configOption("mode"); opt != nil {
		if v := asString(opt["currentValue"]); v != "" {
			c.currentModeID = v
		}
	}
	meta := c.configMetaLocked()
	c.mu.Unlock()
	if meta.Model == "" {
		meta.Model = asString(offered["currentModelId"])
	}
	c.reportMeta(meta)
}

// configMetaLocked is the model and effort the agent's options say are on.
func (c *connection) configMetaLocked() core.ChatMeta {
	return core.ChatMeta{
		Model:       asString(c.configOption("model")["currentValue"]),
		EffortInUse: asString(c.configOption("thought_level")["currentValue"]),
	}
}

func (c *connection) reportMeta(meta core.ChatMeta) {
	if meta != (core.ChatMeta{}) {
		c.host.SetMeta(meta)
	}
}

// configOption finds one of the agent's settings by what it is for. Callers
// hold c.mu, as for everything that reads what the agent offers.
func (c *connection) configOption(category string) jsonValue {
	for _, opt := range c.configOptions {
		if asString(opt["category"]) == category || asString(opt["id"]) == category {
			return opt
		}
	}
	return nil
}

func optionChoices(option jsonValue) []jsonValue {
	out := []jsonValue{}
	for _, entry := range asArray(option["options"]) {
		choice := asRecord(entry)
		if choice["value"] != nil {
			out = append(out, choice)
			continue
		}
		for _, nested := range asArray(choice["options"]) {
			out = append(out, asRecord(nested))
		}
	}
	return out
}

func (c *connection) offeredModes() []string {
	if opt := c.configOption("mode"); opt != nil {
		ids := []string{}
		for _, choice := range optionChoices(opt) {
			if v := asString(choice["value"]); v != "" {
				ids = append(ids, v)
			}
		}
		return ids
	}
	return c.modeIDs
}

func normalise(id string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(id) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func (c *connection) modeIDFor(mode string) string {
	wanted := c.agent.Modes[mode]
	offered := c.offeredModes()
	for _, w := range wanted {
		nw := normalise(w)
		for _, id := range offered {
			if normalise(id) == nw {
				return id
			}
		}
	}
	return ""
}

// effectiveModeID resolves the agent mode id for an app mode. When an agent
// has no native `auto` mode, run under `accept-edits` (if offered) so workspace
// edits go through while autoDecision handles the remaining requests.
func (c *connection) effectiveModeID(mode string) string {
	// Held in its asking mode, every edit of a read-only chat comes here
	// first, and is refused.
	if c.opts.ReadOnly {
		return c.modeIDFor(chat.ModeAsk)
	}
	if id := c.modeIDFor(mode); id != "" {
		return id
	}
	if mode == chat.ModeAuto {
		if id := c.modeIDFor(chat.ModeAcceptEdits); id != "" {
			return id
		}
	}
	return c.modeIDFor(chat.ModeAsk)
}

func (c *connection) appModeFor(modeID string) string {
	if c.effectiveModeID(c.permissionMode) == modeID {
		return c.permissionMode
	}
	for mode := range c.agent.Modes {
		if c.modeIDFor(mode) == modeID {
			return mode
		}
	}
	return ""
}

func (c *connection) setConfig(option jsonValue, value string) error {
	_, err := c.rpc.request("session/set_config_option", map[string]any{
		"sessionId": c.session(),
		"configId":  asString(option["id"]),
		"value":     value,
	})
	return err
}

// applyMode puts the agent in the mode standing for the app's, or the
// closest it has; approvals are then answered to suit (see autoDecision).
func (c *connection) applyMode(mode string) error {
	c.mu.Lock()
	id := c.effectiveModeID(mode)
	opt := c.configOption("mode")
	same := id == "" || id == c.currentModeID
	c.mu.Unlock()
	if same {
		return nil
	}
	var err error
	if opt != nil {
		err = c.setConfig(opt, id)
	} else {
		_, err = c.rpc.request("session/set_mode", map[string]any{"sessionId": c.session(), "modeId": id})
	}
	if err != nil {
		return err
	}
	c.mu.Lock()
	c.currentModeID = id
	c.mu.Unlock()
	return nil
}

// waitsForTurn reports whether a change has to wait for the turn to end:
// only an agent that takes messages mid-turn takes settings there too.
func (c *connection) waitsForTurnLocked() bool { return c.turnsOpen > 0 && !c.agent.Steers }

func (c *connection) applyModel(model string) error {
	c.mu.Lock()
	opt := c.configOption("model")
	if c.waitsForTurnLocked() {
		c.pendingModel = &model
		c.mu.Unlock()
		c.host.SetMeta(core.ChatMeta{Model: model})
		return nil
	}
	c.pendingModel = nil
	c.mu.Unlock()
	var err error
	if opt != nil {
		err = c.setConfig(opt, model)
	} else {
		_, err = c.rpc.request("session/set_model", map[string]any{"sessionId": c.session(), "modelId": model})
	}
	if err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{Model: model})
	return nil
}

func (c *connection) applyEffort(effort string) error {
	c.mu.Lock()
	opt := c.configOption("thought_level")
	value := effort
	if value == "" {
		if choices := optionChoices(opt); len(choices) > 0 {
			value = asString(choices[0]["value"])
		}
	}
	if opt == nil || value == "" {
		c.mu.Unlock()
		return nil
	}
	if c.waitsForTurnLocked() {
		c.pendingEffort = &effort
		c.mu.Unlock()
		c.host.SetMeta(core.ChatMeta{EffortInUse: value})
		return nil
	}
	c.pendingEffort = nil
	c.mu.Unlock()
	if err := c.setConfig(opt, value); err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{EffortInUse: value})
	return nil
}

// applyPending puts in place what was chosen during the turn that just
// ended, so the next prompt runs with it.
func (c *connection) applyPending() {
	c.mu.Lock()
	model, effort := c.pendingModel, c.pendingEffort
	c.pendingModel, c.pendingEffort = nil, nil
	c.mu.Unlock()
	if model != nil {
		if err := c.applyModel(*model); err != nil {
			c.failed("Couldn’t switch models.", err)
		}
	}
	if effort != nil {
		_ = c.applyEffort(*effort)
	}
}

func isEditKind(kind string) bool { return kind == "edit" || kind == "delete" || kind == "move" }

// autoDecision is what the app's mode says about a call without asking the
// user, where the agent's own mode didn't settle it: "allow", "deny", or ""
// to ask.
func (c *connection) autoDecision(raw jsonValue) string {
	kind := asString(raw["kind"])
	c.mu.Lock()
	mode := c.permissionMode
	ownAuto := !c.opts.ReadOnly && c.modeIDFor(chat.ModeAuto) != ""
	c.mu.Unlock()
	looks := IsReadOnlyKind(kind)
	// A read-only chat refuses every change to files, whatever its mode.
	if c.opts.ReadOnly && isEditKind(kind) {
		return "deny"
	}
	switch mode {
	case chat.ModeFullAccess:
		return "allow"
	case chat.ModeAcceptEdits:
		if kind == "edit" || looks {
			return "allow"
		}
	case chat.ModeAuto:
		// Its own auto mode has already reviewed what it asks about.
		if ownAuto {
			return ""
		}
		fine := kind == "edit" || looks
		if c.agent.AutoApprove != nil {
			fine = c.agent.AutoApprove(raw)
		}
		if fine || autoReview(raw) {
			return "allow"
		}
	case chat.ModePlan:
		if !looks {
			return "deny"
		}
	}
	return ""
}

func (c *connection) notice(tone, text string) {
	item := chat.Item{Kind: "notice", ID: "acp:" + shortID(8), Text: text, Tone: tone}
	if tone == "error" && signInRE.MatchString(text) {
		item.Fixes = []chat.Fix{{Kind: "sign-in"}}
	}
	c.host.UpsertItem(item)
}

func (c *connection) abortWaiting() {
	c.mu.Lock()
	defer c.mu.Unlock()
	for g := range c.waiting {
		g.abort()
		delete(c.waiting, g)
	}
}

func (c *connection) ask(id any, approval core.ChatApproval, answer func(core.ChatApprovalResponse) any) {
	gate := &abortGate{ch: make(chan struct{})}
	c.mu.Lock()
	c.waiting[gate] = struct{}{}
	c.mu.Unlock()
	go func() {
		defer func() {
			c.mu.Lock()
			delete(c.waiting, gate)
			c.lastActivity = time.Now()
			c.mu.Unlock()
		}()
		resp, err := c.host.RequestApproval(approval, gate.ch)
		if err != nil {
			c.rpc.respond(id, map[string]any{"outcome": map[string]any{"outcome": "cancelled"}})
			return
		}
		select {
		case <-gate.ch:
			c.rpc.respond(id, map[string]any{"outcome": map[string]any{"outcome": "cancelled"}})
		default:
			c.rpc.respond(id, answer(resp))
		}
	}()
}

// answerPermission settles a call the agent asks about. child is the
// sub-agent it is one of, when it isn't the conversation's own: it goes in
// that one's record, and the approval says whose it is.
func (c *connection) answerPermission(id any, params jsonValue, child *childAgent) {
	toolCall := asRecord(params["toolCall"])
	toolCallID := asString(toolCall["toolCallId"])
	if c.agent.IsQuestion != nil && c.agent.IsQuestion(toolCallID) {
		c.answerQuestion(id, params)
		return
	}
	tl := c.timeline
	if child != nil {
		tl = child.timeline
	}
	raw := tl.mergeTool(toolCall)
	options := mapRecords(asArray(params["options"]))
	choose := func(kinds ...string) any {
		for _, kind := range kinds {
			for _, opt := range options {
				if asString(opt["kind"]) == kind {
					return map[string]any{"outcome": map[string]any{
						"outcome": "selected", "optionId": asString(opt["optionId"]),
					}}
				}
			}
		}
		return cancelled()
	}
	switch c.autoDecision(raw) {
	case "allow":
		c.rpc.respond(id, choose("allow_once", "allow_always"))
		return
	case "deny":
		c.rpc.respond(id, choose("reject_once", "reject_always"))
		return
	}
	item := toToolItem(raw)
	// A child's call relayed onto this conversation isn't this one's step.
	if item.ID != "" && child == nil && !c.relayed(item.ID) {
		c.show(item)
	}
	title := asString(raw["title"])
	switch {
	case item.Name == "Bash":
		title = "Run: " + item.Summary
	case (item.Name == "Edit" || item.Name == "Write") && item.Summary != "":
		title = "Edit: " + item.Summary
	case title == "":
		title = "Use a tool"
	}
	if child != nil {
		title = child.label + ": " + title
	}
	canAlways := slices.ContainsFunc(options, func(opt jsonValue) bool { return asString(opt["kind"]) == "allow_always" })
	c.ask(id, core.ChatApproval{
		ID: toolCallID, ToolName: item.Name, Title: title, Input: item.Input,
		CanAlwaysAllow: canAlways, ReadOnly: IsReadOnlyKind(asString(raw["kind"])),
	}, func(response core.ChatApprovalResponse) any {
		switch response.Decision {
		case "allow-always":
			return choose("allow_always", "allow_once")
		case "allow", "submit":
			return choose("allow_once", "allow_always")
		default:
			return choose("reject_once", "reject_always")
		}
	})
}

func cancelled() any {
	return map[string]any{"outcome": map[string]any{"outcome": "cancelled"}}
}

// answerQuestion puts a question of the agent's to the user, its options the
// answers. Never answered for them, whatever the mode.
func (c *connection) answerQuestion(id any, params jsonValue) {
	toolCall := asRecord(params["toolCall"])
	toolCallID := asString(toolCall["toolCallId"])
	options := mapRecords(asArray(params["options"]))
	q := core.ChatQuestion{Question: asString(toolCall["title"]), Options: []core.ChatQuestionOption{}}
	if q.Question == "" {
		q.Question = "The agent has a question"
	}
	for _, opt := range options {
		q.Options = append(q.Options, core.ChatQuestionOption{Label: asString(opt["name"])})
	}
	input := map[string]any{"questions": []core.ChatQuestion{q}}
	c.ask(id, core.ChatApproval{
		ID: toolCallID, ToolName: "AskUserQuestion", Title: "The agent has a question",
		Input: input, Questions: []core.ChatQuestion{q},
	}, func(response core.ChatApprovalResponse) any {
		given := response.Answers[q.Question]
		at := slices.IndexFunc(options, func(opt jsonValue) bool { return asString(opt["name"]) == given })
		if response.Decision != "answer" || at < 0 {
			return cancelled()
		}
		// The exchange goes into the conversation, as with any other agent.
		itemID := toolCallID
		if itemID == "" {
			itemID = shortID(6)
		}
		c.host.UpsertItem(chat.Item{
			Kind: "tool", ID: "question:" + itemID, Name: "AskUserQuestion", Input: input,
			Status: "done", Answers: map[string]string{q.Question: given},
		})
		return map[string]any{"outcome": map[string]any{
			"outcome": "selected", "optionId": asString(options[at]["optionId"]),
		}}
	})
}

// relayed: a sub-agent's call shown on this conversation's stream as well as
// on its own, which has it.
func (c *connection) relayed(toolCallID string) bool {
	return c.children != nil && isRelayedCall(toolCallID, c.session())
}

func (c *connection) setAwake(next bool) {
	c.mu.Lock()
	same := c.awake == next
	c.awake = next
	c.mu.Unlock()
	if same {
		return
	}
	if !next {
		c.settleTurn()
	}
	c.host.SetWorking(next)
}

// settleTurn closes what a turn leaves open: what was streaming is complete,
// and sub-agents that have reported are done.
func (c *connection) settleTurn() {
	c.timeline.endTurn()
	if c.children != nil {
		c.children.parentTurnEnded()
	}
}

func isConversationUpdate(update jsonValue) bool {
	switch asString(update["sessionUpdate"]) {
	case "user_message_chunk", "agent_message_chunk", "agent_thought_chunk",
		"tool_call", "tool_call_update", "plan":
		return true
	default:
		return false
	}
}

func (c *connection) onNotification(method string, params jsonValue) {
	if method != "session/update" {
		return
	}
	update := asRecord(params["update"])
	c.mu.Lock()
	c.lastActivity = time.Now()
	sessionID, replaying, idle := c.sessionID, c.replaying, c.turnsOpen == 0
	c.mu.Unlock()

	// A sub-agent's conversation, followed on this connection. Any other
	// one's news isn't this chat's.
	from := asString(params["sessionId"])
	if from != "" && c.children != nil && c.children.apply(from, update) {
		return
	}
	if from != "" && sessionID != "" && from != sessionID {
		return
	}
	toolCallID := asString(update["toolCallId"])
	if toolCallID != "" && c.relayed(toolCallID) {
		return
	}
	if isConversationUpdate(update) {
		// The replay of an earlier conversation is only the conversation;
		// what it says about commands and modes still stands.
		if replaying {
			return
		}
		// Work that arrives with no prompt open: the agent picked up where a
		// background command left it.
		if idle {
			c.setAwake(true)
		}
	}
	if !replaying && c.timeline.apply(update) {
		if toolCallID != "" && c.children != nil {
			c.children.onParentTool(c.timeline.tool(toolCallID))
		}
		return
	}
	switch asString(update["sessionUpdate"]) {
	case "available_commands_update":
		commands := []core.ChatCommand{}
		for _, cmd := range mapRecords(asArray(update["availableCommands"])) {
			name := asString(cmd["name"])
			if name == "" || slices.Contains(c.agent.HiddenCommands, name) {
				continue
			}
			commands = append(commands, core.ChatCommand{
				Name:         name,
				Description:  asString(cmd["description"]),
				ArgumentHint: asString(asRecord(cmd["input"])["hint"]),
			})
		}
		c.mu.Lock()
		c.commands = commands
		c.mu.Unlock()
		c.host.SetCommands(slices.Clone(commands))
	case "current_mode_update":
		c.mu.Lock()
		c.currentModeID = asString(update["currentModeId"])
		mode := c.appModeFor(c.currentModeID)
		changed := mode != "" && mode != c.permissionMode
		if changed {
			c.permissionMode = mode
		}
		c.mu.Unlock()
		if changed {
			c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
		}
	case "config_option_update":
		if arr, ok := update["configOptions"].([]any); ok {
			c.mu.Lock()
			c.configOptions = mapRecords(arr)
			meta := c.configMetaLocked()
			c.mu.Unlock()
			c.reportMeta(meta)
		}
	case "session_info_update":
		if title := strings.TrimSpace(asString(update["title"])); title != "" {
			c.setTitle(title)
		}
	case "usage_update":
		used, uOK := asInt(update["used"])
		size, sOK := asInt(update["size"])
		if uOK && sOK && size > 0 {
			c.mu.Lock()
			c.contextUsed, c.contextMax = used, size
			c.mu.Unlock()
			c.host.SetContext(used, size)
		}
		// The end of a reply; for one nobody asked for, the end of it.
		if idle {
			c.setAwake(false)
		}
	}
}

func (c *connection) onRequest(id any, method string, params jsonValue) {
	c.touch()
	if method != "session/request_permission" {
		c.rpc.reject(id, "Not supported here: "+method)
		return
	}
	var child *childAgent
	if c.children != nil {
		child = c.children.find(asString(params["sessionId"]))
	}
	c.answerPermission(id, params, child)
}

func (c *connection) onExit(stderr string) {
	c.mu.Lock()
	c.exited = true
	closing := c.closing
	c.mu.Unlock()
	c.stop()
	c.abortWaiting()
	// Closed first: it says why the turn under way is over.
	defer c.host.SetWorking(false)
	msg := ""
	if !closing {
		msg = strings.TrimSpace(stderr)
		if msg == "" {
			msg = "The agent stopped unexpectedly."
		}
	}
	c.host.Closed(msg)
}

// stop ends what runs beside the conversation.
func (c *connection) stop() {
	c.doneOnce.Do(func() {
		close(c.done)
		if c.children != nil {
			c.children.close()
		}
	})
}

func (c *connection) cancel() {
	c.rpc.notify("session/cancel", map[string]any{"sessionId": c.session()})
	c.abortWaiting()
}

// watchStall ends a turn that went quiet with nothing to wait on (no question
// open, no command still running), so the chat doesn't sit "working".
func (c *connection) watchStall() {
	tick := time.NewTicker(stallCheckMS * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-c.done:
			return
		case <-tick.C:
		}
		c.mu.Lock()
		stuck := (c.turnsOpen > 0 || c.awake) && len(c.waiting) == 0 &&
			time.Since(c.lastActivity) >= stallMS*time.Millisecond
		c.mu.Unlock()
		if !stuck || c.timeline.commandRunning() {
			continue
		}
		c.touch()
		c.cancel()
		c.notice("error", "The agent stopped responding, so the turn was ended.")
		c.setAwake(false)
	}
}

func defuseCommands(text string) string {
	// Agents run "/name" as commands; app-added text must not trigger them.
	var b strings.Builder
	prevSpace := true
	for i := 0; i < len(text); i++ {
		ch := text[i]
		if ch == '/' && prevSpace && i+1 < len(text) && isWordStart(text[i+1]) {
			b.WriteByte('/')
			b.WriteRune('\u200b')
			prevSpace = false
			continue
		}
		b.WriteByte(ch)
		prevSpace = ch == ' ' || ch == '\t' || ch == '\n'
	}
	return b.String()
}

func isWordStart(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') || b == '_'
}

func userMessage(text, instructions string) string {
	instructions = strings.TrimSpace(instructions)
	if instructions == "" {
		return text
	}
	return instructionsOpen + "\nThe user's standing instructions for this conversation:\n" +
		defuseCommands(instructions) + "\n" + instructionsClose + "\n\n" + text
}

func (c *connection) toPrompt(text string, images []core.ChatImage) []any {
	c.mu.Lock()
	instr := ""
	if c.instrPending {
		instr = c.opts.Instructions
		c.instrPending = false
	}
	takesImages := c.promptCaps["image"] == true
	embeds := c.promptCaps["embeddedContext"] == true
	c.mu.Unlock()

	blocks := []any{}
	if message := userMessage(text, instr); message != "" {
		blocks = append(blocks, map[string]any{"type": "text", "text": message})
	}
	dropped := 0
	for i, image := range images {
		var block map[string]any
		switch {
		case image.IsPDF() && embeds:
			// A document goes as embedded context: a resource with its bytes.
			block = map[string]any{
				"type": "resource",
				"resource": map[string]any{
					"uri":      "attachment:///document-" + strconv.Itoa(i+1) + ".pdf",
					"mimeType": image.MediaType,
					"blob":     image.Data,
				},
			}
		case image.IsPDF():
			block = pdfLink(image)
		case takesImages:
			block = map[string]any{"type": "image", "mimeType": image.MediaType, "data": image.Data}
		}
		if block == nil {
			dropped++
			continue
		}
		blocks = append(blocks, block)
	}
	if dropped > 0 {
		c.notice("info", "This agent can’t take attachments sent this way, so they were left out.")
	}
	return blocks
}

// pdfLink hands a PDF over as a link to a copy on disk: the one attachment
// shape every agent takes. Nil when no copy could be made.
func pdfLink(image core.ChatImage) map[string]any {
	raw, err := base64.StdEncoding.DecodeString(image.Data)
	if err != nil {
		return nil
	}
	f, err := os.CreateTemp("", "qterm-attachment-*.pdf")
	if err != nil {
		return nil
	}
	defer f.Close()
	if _, err := f.Write(raw); err != nil {
		return nil
	}
	return map[string]any{
		"type": "resource_link", "uri": (&url.URL{Scheme: "file", Path: f.Name()}).String(),
		"name": "attachment.pdf", "mimeType": image.MediaType, "size": len(raw),
	}
}

// AcceptsAttachment: images when the agent says it takes them; a PDF always,
// as a link when it can't be embedded.
func (c *connection) AcceptsAttachment(mediaType string) bool {
	if mediaType == chat.MediaTypePDF {
		return true
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.promptCaps["image"] == true
}

func (c *connection) runTurn(prompt []any) {
	c.mu.Lock()
	c.turnsOpen++
	c.awake = false
	c.lastActivity = time.Now()
	c.mu.Unlock()
	c.host.SetWorking(true)
	result, err := c.rpc.request("session/prompt", map[string]any{"sessionId": c.session(), "prompt": prompt})
	if err != nil {
		c.failed("Couldn’t send that to the agent.", err)
	}
	switch asString(result["stopReason"]) {
	case "refusal":
		c.notice("error", "The agent declined to go on.")
	case "max_tokens":
		c.notice("info", "The reply hit its length limit.")
	case "max_turn_requests":
		c.notice("info", "The agent stopped after too many steps in one turn.")
	}
	c.mu.Lock()
	c.turnsOpen--
	over := c.turnsOpen == 0
	c.mu.Unlock()
	if !over {
		return
	}
	c.abortWaiting()
	c.settleTurn()
	c.applyPending()
	c.host.SetWorking(false)
	go c.refreshTitle()
}

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	prompt := c.toPrompt(text, images)
	c.mu.Lock()
	open := c.turnsOpen > 0
	c.mu.Unlock()
	if interruptCurrent && open {
		// Into the turn in progress, where the agent takes one that way;
		// otherwise that turn stops and this one goes next.
		if c.agent.Steers {
			go c.runTurn(prompt)
			return
		}
		c.cancel()
	}
	c.host.SetWorking(true)
	go func() {
		c.chain <- struct{}{}
		defer func() { <-c.chain }()
		c.runTurn(prompt)
	}()
}

// CanSteer: whether a message sent mid-turn joins the turn under way.
func (c *connection) CanSteer() bool { return c.agent.Steers }

// MidTurnChanges: the mode applies at once, in how approvals are answered;
// model and effort only where the agent takes messages mid-turn too.
func (c *connection) MidTurnChanges() chat.MidTurnChanges {
	return chat.MidTurnChanges{PermissionMode: true, Model: c.agent.Steers, Effort: c.agent.Steers}
}

func (c *connection) Interrupt() error {
	c.mu.Lock()
	busy := c.turnsOpen > 0 || c.awake
	c.mu.Unlock()
	// Stopping the turn stops the sub-agents it started, too.
	if busy || (c.children != nil && c.children.running()) {
		c.cancel()
		if c.children != nil {
			c.children.stopAll()
		}
	}
	c.setAwake(false)
	return nil
}

func (c *connection) SetPermissionMode(mode string) error {
	c.mu.Lock()
	was := c.permissionMode
	c.permissionMode = mode
	c.mu.Unlock()
	if err := c.applyMode(mode); err != nil {
		c.mu.Lock()
		c.permissionMode = was
		c.mu.Unlock()
		return err
	}
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return nil
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	efforts := []string{}
	for _, choice := range optionChoices(c.configOption("thought_level")) {
		if v := asString(choice["value"]); v != "" {
			efforts = append(efforts, v)
		}
	}
	out := []core.ChatModel{}
	opt := c.configOption("model")
	if opt == nil {
		for _, m := range c.models {
			m.Efforts = efforts
			out = append(out, m)
		}
		return out, nil
	}
	for _, choice := range optionChoices(opt) {
		id := asString(choice["value"])
		if id == "" {
			continue
		}
		label := asString(choice["name"])
		if label == "" {
			label = id
		}
		out = append(out, core.ChatModel{ID: id, Label: label, Description: asString(choice["description"]), Efforts: efforts})
	}
	return out, nil
}

func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]core.ChatCommand{}, c.commands...), nil
}

func (c *connection) SetModel(model string) error   { return c.applyModel(model) }
func (c *connection) SetEffort(effort string) error { return c.applyEffort(effort) }

// ReadContext: the protocol says how full the conversation is, not with what.
func (c *connection) ReadContext() (*chat.ContextBreakdown, error) {
	c.mu.Lock()
	used, size := c.contextUsed, c.contextMax
	c.mu.Unlock()
	return core.ContextFill(used, size), nil
}

// ReadTask: its sub-agents are the only background work the app can see.
func (c *connection) ReadTask(taskID, kind string) (chat.TaskLog, error) {
	if kind == "agent" && c.children != nil {
		return c.children.read(taskID), nil
	}
	return chat.TaskLog{Kind: "unavailable"}, nil
}

// StopTask stops one sub-agent.
func (c *connection) StopTask(taskID string) error {
	if c.children == nil || !c.children.stop(taskID) {
		return fmt.Errorf("That task has already ended.")
	}
	return nil
}

// MCPServers lists MCP servers configured for this chat connection.
func (c *connection) MCPServers() ([]map[string]any, error) {
	out := make([]map[string]any, 0, len(c.opts.MCPServers))
	for _, s := range c.opts.MCPServers {
		name, _ := s["name"].(string)
		if strings.TrimSpace(name) == "" {
			continue
		}
		out = append(out, map[string]any{"name": name, "status": "connected"})
	}
	return out, nil
}

// ReconnectMCP asks the agent to reconnect one MCP server. Unsupported agents
// return core.ErrMCPReconnectUnsupported so the app can reopen the chat session.
func (c *connection) ReconnectMCP(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("Need an MCP server name.")
	}
	sessionID := c.session()
	if sessionID == "" {
		return core.ErrMCPReconnectUnsupported
	}
	if _, err := c.rpc.request("session/reconnect_mcp", map[string]any{"sessionId": sessionID, "name": name}); err != nil {
		// Most agents do not implement this; callers may reopen the chat.
		return core.ErrMCPReconnectUnsupported
	}
	return nil
}

func (c *connection) Close() {
	c.mu.Lock()
	c.closing = true
	c.mu.Unlock()
	c.stop()
	c.abortWaiting()
	c.rpc.close()
}

func openFailure(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	if re, ok := err.(*rpcError); ok && re.code == authRequired {
		return fmt.Errorf("%s", ErrSignIn)
	}
	if signInRE.MatchString(msg) {
		return fmt.Errorf("%s", ErrSignIn)
	}
	return err
}

func shortID(n int) string {
	id := uuid.NewString()
	id = strings.ReplaceAll(id, "-", "")
	if len(id) > n {
		id = id[:n]
	}
	return id
}
