package acp

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

var sessionLostRE = regexp.MustCompile(`(?i)session not found|failed to rebuild agent`)
var signInRE = regexp.MustCompile(`(?i)no browser is available here|authentication required|unauthenticated`)

func (p *provider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	bin, ok := p.resolveBin()
	if !ok {
		return nil, fmt.Errorf("%s", ErrNotInstalled)
	}
	c := &connection{
		agent:          p.agent,
		host:           host,
		opts:           opts,
		permissionMode: opts.PermissionMode,
		waiting:        map[*abortGate]struct{}{},
		commands:       nil,
		lastActivity:   time.Now(),
	}
	if c.permissionMode == "" {
		c.permissionMode = chat.ModeAsk
	}
	c.timeline = newTimeline(c.show, false, "acp-"+shortID(6))

	handlers := rpcHandlers{
		onNotification: c.onNotification,
		onRequest:      c.onRequest,
		onExit:         c.onExit,
	}
	c.rpc = openJSONRPC(bin, p.agent.Args, opts.Cwd, sessionEnv(p.agent.Env, opts.SessionID), handlers)
	if p.agent.Subagents != nil {
		c.subagents = newSubagentTracker(p.agent.Subagents, c.rpc, host, opts.Cwd,
			func() string { return c.sessionID }, c.timeline.closeSegment)
	}
	c.stallTimer = time.AfterFunc(time.Duration(stallCheckMS)*time.Millisecond, c.checkStall)

	if err := c.openSession(); err != nil {
		c.closing = true
		c.rpc.close()
		c.stallTimer.Stop()
		return nil, openFailure(err)
	}
	_ = c.applyMode(c.permissionMode)
	if opts.Model != "" {
		_ = c.applyModel(opts.Model)
	}
	if opts.Effort != "" {
		_ = c.applyEffort(opts.Effort)
	}
	if opts.ResumeID != "" {
		go c.refreshTitle()
	}
	return c, nil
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

func (p *provider) LoadChatHistory(cwd, resumeID string) ([]chat.Item, error) {
	bin, ok := p.resolveBin()
	if !ok || resumeID == "" {
		return nil, nil
	}
	type result struct {
		items []chat.Item
	}
	done := make(chan result, 1)
	items := map[string]chat.Item{}
	var mu sync.Mutex
	tl := newTimeline(func(item chat.Item) {
		mu.Lock()
		items[item.ID] = item
		mu.Unlock()
	}, true, "acp-history-"+shortID(6))

	var rpc *jsonRPC
	rpc = openJSONRPC(bin, p.agent.Args, cwd, p.agent.Env, rpcHandlers{
		onNotification: func(method string, params jsonValue) {
			if method != "session/update" {
				return
			}
			update := asRecord(params["update"])
			// A sub-agent's call relayed onto this conversation isn't its step.
			if id := asString(update["toolCallId"]); p.agent.Subagents != nil && id != "" && IsRelayedCall(id, resumeID) {
				return
			}
			tl.apply(update)
		},
		onRequest: func(id any, method string, _ jsonValue) {
			rpc.reject(id, "Not supported here: "+method)
		},
		onExit: func(string) {
			select {
			case done <- result{}:
			default:
			}
		},
	})

	timer := time.AfterFunc(time.Duration(historyTimeout)*time.Millisecond, func() {
		select {
		case done <- result{}:
		default:
		}
		rpc.close()
	})

	go func() {
		init, err := rpc.request("initialize", map[string]any{
			"protocolVersion": protocolVersion,
			"clientCapabilities": map[string]any{
				"fs":       map[string]any{"readTextFile": false, "writeTextFile": false},
				"terminal": false,
			},
			"clientInfo": map[string]any{"name": "qterm", "title": "Qterm", "version": core.PluginVersion()},
		})
		if err != nil {
			select {
			case done <- result{}:
			default:
			}
			rpc.close()
			return
		}
		caps := asRecord(init["agentCapabilities"])
		if caps["loadSession"] != true {
			select {
			case done <- result{}:
			default:
			}
			rpc.close()
			return
		}
		if _, err := rpc.request("session/load", map[string]any{
			"sessionId": resumeID, "cwd": cwd, "mcpServers": []any{},
		}); err != nil {
			select {
			case done <- result{}:
			default:
			}
			rpc.close()
			return
		}
		mu.Lock()
		out := make([]chat.Item, 0, len(items))
		for _, it := range items {
			if it.Kind == "tool" && it.Status == "running" {
				it.Status = "done"
			}
			out = append(out, it)
		}
		mu.Unlock()
		select {
		case done <- result{items: out}:
		default:
		}
		rpc.close()
	}()

	res := <-done
	timer.Stop()
	return res.items, nil
}

type connection struct {
	agent    Agent
	host     core.ChatHost
	opts     core.ChatStartOptions
	rpc      *jsonRPC
	timeline *timeline
	// Its sub-agents, for an agent that runs them as conversations of their own.
	subagents       *subagentTracker
	stallTimer      *time.Timer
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
	hasContext      bool
	canListSessions bool
	titledByAgent   bool
	instrPending    bool
	replaying       bool
	turnsOpen       int
	awake           bool
	lastActivity    time.Time
	waiting         map[*abortGate]struct{}
	chain           chan struct{}
	chainOnce       sync.Once
	// A model or effort picked mid-turn on an agent that can't take it
	// then, held for when the turn ends.
	heldModel  *string
	heldEffort *string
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

func (c *connection) ensureChain() {
	c.chainOnce.Do(func() {
		c.chain = make(chan struct{}, 1)
		c.chain <- struct{}{}
	})
}

func (c *connection) openSession() error {
	init, err := c.rpc.request("initialize", map[string]any{
		"protocolVersion": protocolVersion,
		"clientCapabilities": map[string]any{
			"fs":       map[string]any{"readTextFile": false, "writeTextFile": false},
			"terminal": false,
		},
		"clientInfo": map[string]any{"name": "qterm", "title": "Qterm", "version": core.PluginVersion()},
	})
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
	c.promptCaps = asRecord(caps["promptCapabilities"])
	c.canListSessions = asRecord(caps["sessionCapabilities"])["list"] != nil && asRecord(caps["sessionCapabilities"])["list"] != false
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
		c.instrPending = instructions != "" && meta == nil
		params := map[string]any{"cwd": c.opts.Cwd, "mcpServers": mcpServers}
		if meta != nil {
			params["_meta"] = meta
		}
		opened, err := c.rpc.request("session/new", params)
		if err != nil {
			return nil, err
		}
		c.sessionID = asString(opened["sessionId"])
		if c.sessionID == "" {
			return nil, fmt.Errorf("The agent didn’t open a conversation.")
		}
		return opened, nil
	}

	var opened jsonValue
	if c.opts.ResumeID != "" {
		c.sessionID = c.opts.ResumeID
		params := map[string]any{
			"sessionId": c.opts.ResumeID, "cwd": c.opts.Cwd, "mcpServers": mcpServers,
		}
		sessionCaps := asRecord(caps["sessionCapabilities"])
		if sessionCaps["resume"] != nil && sessionCaps["resume"] != false {
			opened, err = c.rpc.request("session/resume", params)
		} else if caps["loadSession"] == true {
			c.replaying = true
			opened, err = c.rpc.request("session/load", params)
			c.replaying = false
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
		}
	} else {
		opened, err = openNew()
		if err != nil {
			return err
		}
	}
	if c.host != nil {
		c.host.SetResumeID(c.sessionID)
	}
	c.readSessionState(opened)
	return nil
}

// refreshTitle asks session/list for the agent-generated title when the server
// did not push one via session_info_update.
func (c *connection) refreshTitle() {
	if c.closing || c.exited || !c.canListSessions || c.titledByAgent || c.sessionID == "" {
		return
	}
	res, err := c.rpc.request("session/list", map[string]any{"cwd": c.opts.Cwd})
	if err != nil {
		return
	}
	for _, raw := range asArray(res["sessions"]) {
		entry := asRecord(raw)
		if asString(entry["sessionId"]) != c.sessionID {
			continue
		}
		title := strings.TrimSpace(asString(entry["title"]))
		if title != "" && title != "(untitled)" {
			c.titledByAgent = true
			core.SetChatTitle(c.host, title)
		}
		return
	}
}

func (c *connection) readSessionState(opened jsonValue) {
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
	model := ""
	if opt := c.configOption("model"); opt != nil {
		model = asString(opt["currentValue"])
	}
	if model == "" {
		model = asString(offered["currentModelId"])
	}
	effort := ""
	if opt := c.configOption("thought_level"); opt != nil {
		effort = asString(opt["currentValue"])
	}
	meta := core.ChatMeta{}
	if model != "" {
		meta.Model = model
	}
	if effort != "" {
		meta.EffortInUse = effort
	}
	if meta.Model != "" || meta.EffortInUse != "" {
		c.host.SetMeta(meta)
	}
}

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
		"sessionId": c.sessionID,
		"configId":  asString(option["id"]),
		"value":     value,
	})
	return err
}

func (c *connection) applyMode(mode string) error {
	id := c.effectiveModeID(mode)
	if id == "" || id == c.currentModeID {
		return nil
	}
	if opt := c.configOption("mode"); opt != nil {
		if err := c.setConfig(opt, id); err != nil {
			return err
		}
	} else {
		if _, err := c.rpc.request("session/set_mode", map[string]any{
			"sessionId": c.sessionID, "modeId": id,
		}); err != nil {
			return err
		}
	}
	c.currentModeID = id
	return nil
}

// holdForNextTurn: a model or effort change can't reach the turn under way,
// so it waits for that turn to end.
func (c *connection) holdForNextTurn() bool {
	return c.turnsOpen > 0 && !c.agent.Steers
}

func (c *connection) applyModel(model string) error {
	if c.holdForNextTurn() {
		c.mu.Lock()
		c.heldModel = &model
		c.mu.Unlock()
		c.host.SetMeta(core.ChatMeta{Model: model})
		return nil
	}
	c.mu.Lock()
	c.heldModel = nil
	c.mu.Unlock()
	if opt := c.configOption("model"); opt != nil {
		if err := c.setConfig(opt, model); err != nil {
			return err
		}
	} else {
		if _, err := c.rpc.request("session/set_model", map[string]any{
			"sessionId": c.sessionID, "modelId": model,
		}); err != nil {
			return err
		}
	}
	c.host.SetMeta(core.ChatMeta{Model: model})
	return nil
}

func (c *connection) applyEffort(effort string) error {
	opt := c.configOption("thought_level")
	if opt == nil {
		return nil
	}
	value := effort
	if value == "" {
		choices := optionChoices(opt)
		if len(choices) == 0 {
			return nil
		}
		value = asString(choices[0]["value"])
	}
	if value == "" {
		return nil
	}
	if c.holdForNextTurn() {
		c.mu.Lock()
		c.heldEffort = &effort
		c.mu.Unlock()
		c.host.SetMeta(core.ChatMeta{EffortInUse: value})
		return nil
	}
	c.mu.Lock()
	c.heldEffort = nil
	c.mu.Unlock()
	if err := c.setConfig(opt, value); err != nil {
		return err
	}
	c.host.SetMeta(core.ChatMeta{EffortInUse: value})
	return nil
}

// applyHeld sends the model and effort picked during the turn that just
// ended, before the next prompt runs.
func (c *connection) applyHeld() {
	c.mu.Lock()
	model, effort := c.heldModel, c.heldEffort
	c.heldModel, c.heldEffort = nil, nil
	closing := c.closing || c.exited
	c.mu.Unlock()
	if closing {
		return
	}
	if model != nil {
		if err := c.applyModel(*model); err != nil {
			c.notice("error", "Couldn’t switch models.\n"+err.Error())
		}
	}
	if effort != nil {
		_ = c.applyEffort(*effort)
	}
}

func (c *connection) autoDecision(raw jsonValue) string {
	kind := asString(raw["kind"])
	// A read-only chat refuses every change to files, whatever its mode.
	if c.opts.ReadOnly && (kind == "edit" || kind == "delete" || kind == "move") {
		return "deny"
	}
	switch c.permissionMode {
	case chat.ModeFullAccess:
		return "allow"
	case chat.ModeAcceptEdits:
		if kind == "edit" {
			return "allow"
		}
		if _, ok := readOnlyKinds[kind]; ok {
			return "allow"
		}
	case chat.ModeAuto:
		if c.modeIDFor(chat.ModeAuto) == "" {
			if c.agent.AutoApprove != nil {
				if c.agent.AutoApprove(raw) {
					return "allow"
				}
			} else if kind == "edit" || IsReadOnlyKind(kind) {
				return "allow"
			}
			// No auto mode of its own here: the app reviews in its place.
			if c.agent.AutoReview && autoReview(raw) {
				return "allow"
			}
		}
	case chat.ModePlan:
		if _, ok := readOnlyKinds[kind]; !ok {
			return "deny"
		}
	}
	return ""
}

func (c *connection) notice(tone, text string) {
	c.host.UpsertItem(chat.Item{
		Kind: "notice", ID: "acp:" + shortID(8), Text: text, Status: tone,
	})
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
			c.mu.Unlock()
			c.lastActivity = time.Now()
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

// show puts a parent timeline item on screen. A call that starts a sub-agent
// is shown with what its child has done folded in, and again as it gets on.
func (c *connection) show(item chat.Item) {
	if c.subagents != nil && item.Kind == "tool" && item.Name == "Agent" {
		c.host.UpsertItem(c.subagents.showLaunch(item))
		return
	}
	c.host.UpsertItem(item)
}

func (c *connection) answerPermission(id any, params jsonValue) {
	toolCall := asRecord(params["toolCall"])
	toolCallID := asString(toolCall["toolCallId"])
	if c.agent.IsQuestion != nil && c.agent.IsQuestion(toolCallID) {
		c.answerQuestion(id, params)
		return
	}
	// One of a sub-agent's calls goes in the child's own record, and the
	// approval says whose it is.
	var raw jsonValue
	childLabel := ""
	if from := asString(params["sessionId"]); c.subagents != nil && from != "" && from != c.sessionID {
		if merged, label, ok := c.subagents.mergeChildTool(from, toolCall); ok {
			raw, childLabel = merged, label
		}
	}
	if raw == nil {
		raw = c.timeline.mergeTool(toolCall)
	}
	options := mapRecords(asArray(params["options"]))
	choose := func(kinds ...string) any {
		for _, kind := range kinds {
			for _, opt := range options {
				if asString(opt["kind"]) == kind {
					return map[string]any{
						"outcome": map[string]any{
							"outcome":  "selected",
							"optionId": asString(opt["optionId"]),
						},
					}
				}
			}
		}
		return map[string]any{"outcome": map[string]any{"outcome": "cancelled"}}
	}
	kind := asString(raw["kind"])
	if auto := c.autoDecision(raw); auto != "" {
		if auto == "allow" {
			c.rpc.respond(id, choose("allow_once", "allow_always"))
		} else {
			c.rpc.respond(id, choose("reject_once", "reject_always"))
		}
		return
	}
	item := toToolItem(raw)
	// A child's call relayed onto this conversation isn't this one's step.
	if item.ID != "" && childLabel == "" && (c.subagents == nil || !c.subagents.isRelayed(item.ID)) {
		c.host.UpsertItem(item)
	}
	title := asString(raw["title"])
	if title == "" {
		title = "Use a tool"
	}
	if item.Name == "Bash" {
		title = "Run: " + item.Summary
	} else if (item.Name == "Edit" || item.Name == "Write") && item.Summary != "" {
		title = "Edit: " + item.Summary
	}
	if childLabel != "" {
		title = childLabel + ": " + title
	}
	canAlways := false
	for _, opt := range options {
		if asString(opt["kind"]) == "allow_always" {
			canAlways = true
			break
		}
	}
	_, readOnly := readOnlyKinds[kind]
	c.ask(id, core.ChatApproval{
		ID: toolCallID, ToolName: item.Name, Title: title,
		CanAlwaysAllow: canAlways, ReadOnly: readOnly,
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

func (c *connection) answerQuestion(id any, params jsonValue) {
	toolCall := asRecord(params["toolCall"])
	options := mapRecords(asArray(params["options"]))
	qText := asString(toolCall["title"])
	if qText == "" {
		qText = "The agent has a question"
	}
	q := core.ChatQuestion{Question: qText}
	for _, opt := range options {
		q.Options = append(q.Options, core.ChatQuestionOption{Label: asString(opt["name"])})
	}
	c.ask(id, core.ChatApproval{
		ID: asString(toolCall["toolCallId"]), ToolName: "AskUserQuestion",
		Title: "The agent has a question", Questions: []core.ChatQuestion{q},
	}, func(response core.ChatApprovalResponse) any {
		given := ""
		if response.Decision == "answer" {
			given = response.Answers[q.Question]
		}
		var chosen jsonValue
		for _, opt := range options {
			if asString(opt["name"]) == given {
				chosen = opt
				break
			}
		}
		if chosen == nil {
			return map[string]any{"outcome": map[string]any{"outcome": "cancelled"}}
		}
		c.host.UpsertItem(chat.Item{
			Kind: "tool", ID: "question:" + shortID(6), Name: "AskUserQuestion",
			Status: "done", Answers: map[string]string{q.Question: given},
		})
		return map[string]any{
			"outcome": map[string]any{
				"outcome":  "selected",
				"optionId": asString(chosen["optionId"]),
			},
		}
	})
}

func (c *connection) setAwake(next bool) {
	if c.awake == next {
		return
	}
	c.awake = next
	if !next {
		c.timeline.endTurn()
		if c.subagents != nil {
			c.subagents.parentTurnEnded()
		}
	}
	c.host.SetWorking(next)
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
	c.lastActivity = time.Now()
	update := asRecord(params["update"])
	from := asString(params["sessionId"])
	toolCallID := asString(update["toolCallId"])
	if c.subagents != nil {
		// A sub-agent's conversation, followed on this connection.
		if from != "" && c.subagents.owns(from) {
			c.subagents.apply(from, update)
			return
		}
		// Any other conversation's news isn't this chat's.
		if from != "" && c.sessionID != "" && from != c.sessionID {
			return
		}
		// A sub-agent's call relayed here: its own conversation has it.
		if toolCallID != "" && c.subagents.isRelayed(toolCallID) {
			return
		}
	}
	if c.replaying && isConversationUpdate(update) {
		return
	}
	if !c.replaying && c.turnsOpen == 0 && isConversationUpdate(update) {
		c.setAwake(true)
	}
	if !c.replaying && c.timeline.apply(update) {
		if c.subagents != nil && toolCallID != "" {
			if call := c.timeline.tools[toolCallID]; call != nil {
				c.subagents.onParentTool(call)
			}
		}
		return
	}
	switch asString(update["sessionUpdate"]) {
	case "available_commands_update":
		hidden := map[string]struct{}{}
		for _, name := range c.agent.HiddenCommands {
			hidden[name] = struct{}{}
		}
		c.commands = nil
		for _, cmd := range asArray(update["availableCommands"]) {
			rec := asRecord(cmd)
			name := asString(rec["name"])
			if name == "" {
				continue
			}
			if _, skip := hidden[name]; skip {
				continue
			}
			c.commands = append(c.commands, core.ChatCommand{
				Name:         name,
				Description:  asString(rec["description"]),
				ArgumentHint: asString(asRecord(rec["input"])["hint"]),
			})
		}
		c.host.SetCommands(c.commands)
	case "current_mode_update":
		c.currentModeID = asString(update["currentModeId"])
		if mode := c.appModeFor(c.currentModeID); mode != "" && mode != c.permissionMode {
			c.permissionMode = mode
			c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
		}
	case "config_option_update":
		if arr, ok := update["configOptions"].([]any); ok {
			c.configOptions = mapRecords(arr)
			model, effort := "", ""
			if opt := c.configOption("model"); opt != nil {
				model = asString(opt["currentValue"])
			}
			if opt := c.configOption("thought_level"); opt != nil {
				effort = asString(opt["currentValue"])
			}
			meta := core.ChatMeta{}
			if model != "" {
				meta.Model = model
			}
			if effort != "" {
				meta.EffortInUse = effort
			}
			if meta.Model != "" || meta.EffortInUse != "" {
				c.host.SetMeta(meta)
			}
		}
	case "session_info_update":
		if title := strings.TrimSpace(asString(update["title"])); title != "" {
			c.titledByAgent = true
			core.SetChatTitle(c.host, title)
		}
	case "usage_update":
		used, uOK := asInt(update["used"])
		max, mOK := asInt(update["size"])
		if uOK && mOK && max > 0 {
			c.contextUsed, c.contextMax, c.hasContext = used, max, true
			c.host.SetContext(used, max)
		}
		if c.turnsOpen == 0 {
			c.setAwake(false)
		}
	}
}

func (c *connection) onRequest(id any, method string, params jsonValue) {
	c.lastActivity = time.Now()
	if method == "session/request_permission" {
		c.answerPermission(id, params)
		return
	}
	c.rpc.reject(id, "Not supported here: "+method)
}

func (c *connection) onExit(stderr string) {
	c.exited = true
	if c.stallTimer != nil {
		c.stallTimer.Stop()
	}
	if c.subagents != nil {
		c.subagents.close()
	}
	c.abortWaiting()
	c.host.SetWorking(false)
	msg := ""
	if !c.closing {
		msg = strings.TrimSpace(stderr)
		if msg == "" {
			msg = "The agent stopped unexpectedly."
		}
	}
	c.host.Closed(msg)
}

func (c *connection) cancel() {
	c.rpc.notify("session/cancel", map[string]any{"sessionId": c.sessionID})
	c.abortWaiting()
}

func (c *connection) checkStall() {
	defer func() {
		if !c.closing && !c.exited {
			c.stallTimer = time.AfterFunc(time.Duration(stallCheckMS)*time.Millisecond, c.checkStall)
		}
	}()
	if c.turnsOpen == 0 && !c.awake {
		return
	}
	c.mu.Lock()
	waiting := len(c.waiting) > 0
	c.mu.Unlock()
	if waiting || c.timeline.commandRunning() {
		return
	}
	if time.Since(c.lastActivity) < time.Duration(stallMS)*time.Millisecond {
		return
	}
	c.lastActivity = time.Now()
	c.cancel()
	c.notice("error", "The agent stopped responding, so the turn was ended.")
	c.setAwake(false)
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
	blocks := []any{}
	instr := ""
	if c.instrPending {
		instr = c.opts.Instructions
		c.instrPending = false
	}
	message := userMessage(text, instr)
	if message != "" {
		blocks = append(blocks, map[string]any{"type": "text", "text": message})
	}
	dropped := 0
	for i, image := range images {
		switch {
		case !c.AcceptsAttachment(image.MediaType):
			dropped++
		case image.IsPDF():
			// A document goes as embedded context: a resource with its bytes.
			blocks = append(blocks, map[string]any{
				"type": "resource",
				"resource": map[string]any{
					"uri":      "attachment:///document-" + strconv.Itoa(i+1) + ".pdf",
					"mimeType": image.MediaType,
					"blob":     image.Data,
				},
			})
		default:
			blocks = append(blocks, map[string]any{
				"type": "image", "mimeType": image.MediaType, "data": image.Data,
			})
		}
	}
	if dropped > 0 {
		c.notice("info", "This agent can’t take attachments sent this way, so they were left out.")
	}
	return blocks
}

// AcceptsAttachment: images when the agent says it takes them, PDFs when it
// takes embedded documents.
func (c *connection) AcceptsAttachment(mediaType string) bool {
	if mediaType == chat.MediaTypePDF {
		return c.promptCaps["embeddedContext"] == true
	}
	return c.promptCaps["image"] == true
}

func (c *connection) runTurn(prompt []any) {
	c.turnsOpen++
	c.awake = false
	c.lastActivity = time.Now()
	c.host.SetWorking(true)
	defer func() {
		c.turnsOpen--
		if c.turnsOpen == 0 {
			c.abortWaiting()
			c.timeline.endTurn()
			if c.subagents != nil {
				c.subagents.parentTurnEnded()
			}
			c.applyHeld()
			c.host.SetWorking(false)
			go c.refreshTitle()
		}
	}()
	result, err := c.rpc.request("session/prompt", map[string]any{
		"sessionId": c.sessionID, "prompt": prompt,
	})
	if err != nil {
		if !c.closing && !c.exited {
			c.notice("error", "Couldn’t send that to the agent.\n"+err.Error())
		}
		return
	}
	switch asString(result["stopReason"]) {
	case "refusal":
		c.notice("error", "The agent declined to go on.")
	case "max_tokens":
		c.notice("info", "The reply hit its length limit.")
	case "max_turn_requests":
		c.notice("info", "The agent stopped after too many steps in one turn.")
	}
}

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	prompt := c.toPrompt(text, images)
	if interruptCurrent && c.turnsOpen > 0 {
		if c.agent.Steers {
			go c.runTurn(prompt)
			return
		}
		c.cancel()
	}
	c.host.SetWorking(true)
	c.ensureChain()
	go func() {
		<-c.chain
		defer func() { c.chain <- struct{}{} }()
		c.runTurn(prompt)
	}()
}

// CanSteer: whether a message sent mid-turn joins the turn under way.
func (c *connection) CanSteer() bool { return c.agent.Steers }

// MidTurnChanges: the mode applies live (the app decides each call by it);
// model and effort only on an agent that takes messages mid-turn.
func (c *connection) MidTurnChanges() core.ChatMidTurnChanges {
	return core.ChatMidTurnChanges{PermissionMode: true, Model: c.agent.Steers, Effort: c.agent.Steers}
}

func (c *connection) Interrupt() error {
	// Stopping the turn stops the sub-agents it started, too.
	childrenRunning := c.subagents != nil && c.subagents.running()
	if c.turnsOpen > 0 || c.awake || childrenRunning {
		c.cancel()
		if c.subagents != nil {
			c.subagents.stopAll()
		}
	}
	c.setAwake(false)
	return nil
}

// ReadTask: its sub-agents are the only background work the app can see.
func (c *connection) ReadTask(taskID, kind string) (chat.TaskLog, error) {
	if kind != "agent" || c.subagents == nil {
		return chat.TaskLog{Kind: "unavailable"}, nil
	}
	return c.subagents.read(taskID), nil
}

// StopTask stops one of its sub-agents.
func (c *connection) StopTask(taskID string) error {
	if c.subagents == nil {
		return fmt.Errorf("This agent can’t stop its tasks.")
	}
	c.subagents.stopChild(taskID)
	return nil
}

func (c *connection) SetPermissionMode(mode string) error {
	c.permissionMode = mode
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return c.applyMode(mode)
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	effortOpt := c.configOption("thought_level")
	efforts := []string{}
	if effortOpt != nil {
		for _, choice := range optionChoices(effortOpt) {
			if v := asString(choice["value"]); v != "" {
				efforts = append(efforts, v)
			}
		}
	}
	if opt := c.configOption("model"); opt != nil {
		out := []core.ChatModel{}
		for _, choice := range optionChoices(opt) {
			id := asString(choice["value"])
			if id == "" {
				continue
			}
			label := asString(choice["name"])
			if label == "" {
				label = id
			}
			out = append(out, core.ChatModel{
				ID: id, Label: label, Description: asString(choice["description"]), Efforts: efforts,
			})
		}
		return out, nil
	}
	out := make([]core.ChatModel, len(c.models))
	for i, m := range c.models {
		m.Efforts = efforts
		out[i] = m
	}
	return out, nil
}

func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	return append([]core.ChatCommand{}, c.commands...), nil
}

func (c *connection) SetModel(model string) error   { return c.applyModel(model) }
func (c *connection) SetEffort(effort string) error { return c.applyEffort(effort) }

// MCPServers lists MCP servers configured for this chat connection.
func (c *connection) MCPServers() ([]map[string]any, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]map[string]any, 0, len(c.opts.MCPServers))
	for _, s := range c.opts.MCPServers {
		name, _ := s["name"].(string)
		if strings.TrimSpace(name) == "" {
			continue
		}
		out = append(out, map[string]any{
			"name":   name,
			"status": "connected",
		})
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
	if c.rpc == nil || c.sessionID == "" {
		return core.ErrMCPReconnectUnsupported
	}
	_, err := c.rpc.request("session/reconnect_mcp", map[string]any{
		"sessionId": c.sessionID,
		"name":      name,
	})
	if err != nil {
		// Most agents do not implement this yet; callers may reopen the chat.
		return core.ErrMCPReconnectUnsupported
	}
	return nil
}

func (c *connection) Close() {
	c.closing = true
	if c.stallTimer != nil {
		c.stallTimer.Stop()
	}
	if c.subagents != nil {
		c.subagents.close()
	}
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
