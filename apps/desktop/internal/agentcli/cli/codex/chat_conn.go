package codex

import (
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

const modelsKept = 5 * time.Minute

func (provider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	bin, ok := resolveBin()
	if !ok {
		return nil, fmt.Errorf("%s", errNotInstalled)
	}
	c := newConnection(opts, host)
	rpc := openRPC(bin, opts.Cwd, opts.SessionID, acp.RPCHandlers{
		OnNotification: c.onNotification,
		OnRequest:      c.onRequest,
		OnExit:         c.onExit,
	})
	c.setRPC(rpc)
	if err := c.open(); err != nil {
		if err.Error() == "The agent stopped." {
			// Its last words arrive just after the requests fail.
			select {
			case <-c.exited:
			case <-time.After(500 * time.Millisecond):
			}
		}
		c.mu.Lock()
		c.closing = true
		stderr := strings.TrimSpace(c.startStderr)
		c.mu.Unlock()
		rpc.Close()
		if err.Error() == "The agent stopped." && stderr != "" {
			err = fmt.Errorf("%s", stderr)
		}
		msg, fixes := startFailure(err)
		host.UpsertItem(chat.Item{
			Kind: "notice", ID: "codex:start", Tone: "error", Status: "error",
			Text: msg, Fixes: fixes,
		})
		return nil, fmt.Errorf("%s", msg)
	}
	return c, nil
}

type connection struct {
	host core.ChatHost
	opts core.ChatStartOptions

	mu             sync.Mutex
	rpc            rpcClient
	threadID       string
	turnID         string
	lastTurnID     string
	turnActive     bool // a turn is starting or running
	stopRequested  bool // interrupt asked for before the turn had an id
	queue          [][]any
	permissionMode string
	model          string
	effort         string
	tier           string // how fast it answers; "" leaves it to the account
	started        bool
	closing        bool
	startStderr    string
	early          []string
	exited         chan struct{}
	exitOnce       sync.Once
	// Text that arrives in pieces, by item, and the items seen so far (an
	// approval names the item it is about, not what that item does).
	streamed    map[string]string
	summaryPart map[string]int
	items       map[string]chat.Item
	waiting     map[string]*gate
	limits      map[string]any
	mcpStatus   map[string]map[string]any
	// The last request's token counts, with the size of the window.
	lastUsage     map[string]any
	models        []core.ChatModel
	modelsFetched time.Time
}

// gate is one approval being waited on, aborted when the turn ends under it.
type gate struct {
	ch     chan struct{}
	silent atomic.Bool // the server settled it itself; send nothing back
	once   sync.Once
}

func (g *gate) abort() { g.once.Do(func() { close(g.ch) }) }

func (g *gate) aborted() bool {
	select {
	case <-g.ch:
		return true
	default:
		return false
	}
}

func newConnection(opts core.ChatStartOptions, host core.ChatHost) *connection {
	mode := opts.PermissionMode
	if mode == "" {
		mode = chat.ModeAsk
	}
	return &connection{
		host:           host,
		opts:           opts,
		permissionMode: chat.NormalizePermissionMode(mode),
		model:          opts.Model,
		effort:         opts.Effort,
		tier:           opts.Boosts.Speed,
		streamed:       map[string]string{},
		summaryPart:    map[string]int{},
		items:          map[string]chat.Item{},
		waiting:        map[string]*gate{},
		limits:         map[string]any{},
		mcpStatus:      map[string]map[string]any{},
		exited:         make(chan struct{}),
	}
}

func (c *connection) setRPC(rpc rpcClient) {
	c.mu.Lock()
	c.rpc = rpc
	c.mu.Unlock()
}

func (c *connection) client() rpcClient {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.rpc
}

// open shakes hands and starts or resumes the thread.
func (c *connection) open() error {
	rpc := c.client()
	if err := handshake(rpc); err != nil {
		return err
	}
	method := "thread/start"
	if c.opts.ResumeID != "" {
		method = "thread/resume"
	}
	opts := c.opts
	opts.PermissionMode = c.permissionMode
	opened, err := rpc.Request(method, threadParams(opts))
	if err != nil {
		return err
	}
	threadID := asString(asRecord(opened["thread"])["id"])
	if threadID == "" {
		return fmt.Errorf("%s", errNoThread)
	}
	model := asString(opened["model"])
	effort := asString(opened["reasoningEffort"])
	c.mu.Lock()
	c.threadID = threadID
	c.started = true
	if model != "" {
		c.model = model
	}
	if effort != "" && c.effort == "" {
		c.effort = effort
	}
	mode := c.permissionMode
	early := c.early
	c.early = nil
	c.mu.Unlock()
	for _, text := range early {
		c.notice("info", text)
	}
	c.host.SetResumeID(threadID)
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode, Model: model, EffortInUse: effort})
	return nil
}

func (c *connection) upsert(item chat.Item) {
	c.mu.Lock()
	c.items[item.ID] = item
	c.mu.Unlock()
	c.host.UpsertItem(item)
}

func (c *connection) notice(tone, text string, fixes ...chat.Fix) {
	item := chat.Item{Kind: "notice", ID: "codex:" + shortID(), Tone: tone, Text: text, Fixes: fixes}
	if tone == "error" {
		item.Status = "error"
	}
	c.host.UpsertItem(item)
}

func shortID() string {
	return strings.ReplaceAll(uuid.NewString(), "-", "")[:8]
}

func (c *connection) abortWaiting() {
	c.mu.Lock()
	gates := make([]*gate, 0, len(c.waiting))
	for k, g := range c.waiting {
		gates = append(gates, g)
		delete(c.waiting, k)
	}
	c.mu.Unlock()
	for _, g := range gates {
		g.abort()
	}
}

// turnEnded settles a turn and starts the next queued one, if any.
func (c *connection) turnEnded(turnID string) {
	c.abortWaiting()
	c.mu.Lock()
	if turnID != "" {
		c.lastTurnID = turnID
	}
	c.turnID = ""
	c.stopRequested = false
	var next []any
	if len(c.queue) > 0 && !c.closing {
		next = c.queue[0]
		c.queue = c.queue[1:]
	}
	c.turnActive = next != nil
	c.mu.Unlock()
	if next != nil {
		c.startTurn(next)
		return
	}
	c.host.SetWorking(false)
}

// ── From the server ─────────────────────────────────────────────────────────

func (c *connection) onNotification(method string, params map[string]any) {
	switch method {
	case "turn/started":
		id := asString(asRecord(params["turn"])["id"])
		c.mu.Lock()
		if id != "" {
			c.turnID = id
		}
		c.turnActive = true
		stop := c.stopRequested && id != ""
		c.stopRequested = false
		c.mu.Unlock()
		c.host.SetWorking(true)
		if stop {
			go c.interruptTurn(id)
		}
	case "turn/completed":
		turn := asRecord(params["turn"])
		id := asString(turn["id"])
		if asString(turn["status"]) == "failed" {
			c.mu.Lock()
			limits := c.limits
			c.mu.Unlock()
			c.host.UpsertItem(errorNotice("codex-error:"+id, asRecord(turn["error"]), limits))
		}
		c.turnEnded(id)
	case "item/started", "item/completed":
		c.onItem(method, params["item"])
	case "item/agentMessage/delta", "item/plan/delta":
		c.onTextDelta("assistant", params, false)
	case "item/reasoning/summaryTextDelta":
		c.onTextDelta("thinking", params, true)
	case "item/commandExecution/outputDelta":
		id := asString(params["itemId"])
		c.mu.Lock()
		text := c.streamed[id] + asString(params["delta"])
		c.streamed[id] = text
		item, ok := c.items[id]
		c.mu.Unlock()
		if ok && item.Kind == "tool" {
			item.Result = tail(text)
			c.upsert(item)
		}
	case "item/fileChange/patchUpdated":
		id := asString(params["itemId"])
		c.mu.Lock()
		known, ok := c.items[id]
		c.mu.Unlock()
		status := "running"
		if ok {
			status = known.Status
		}
		c.upsert(fileChangeItem(id, params["changes"], status))
	case "turn/plan/updated":
		if item, ok := planItem(asString(params["turnId"]), params); ok {
			c.upsert(item)
		}
	case "thread/name/updated":
		title := asString(params["name"])
		if title == "" {
			title = asString(params["title"])
		}
		if title == "" {
			title = asString(asRecord(params["thread"])["name"])
		}
		if title = strings.TrimSpace(title); title != "" {
			core.SetChatTitle(c.host, title)
		}
	case "thread/tokenUsage/updated":
		usage := asRecord(params["tokenUsage"])
		used, uok := asNumber(asRecord(usage["last"])["totalTokens"])
		max, mok := asNumber(usage["modelContextWindow"])
		if uok && mok && max > 0 {
			c.mu.Lock()
			c.lastUsage = usage
			c.mu.Unlock()
			c.host.SetContext(int(used), int(max))
		}
	case "account/rateLimits/updated":
		// Sparse: merge into the last snapshot.
		c.mu.Lock()
		merged := map[string]any{}
		for k, v := range c.limits {
			merged[k] = v
		}
		for k, v := range asRecord(params["rateLimits"]) {
			if v != nil {
				merged[k] = v
			}
		}
		c.limits = merged
		c.mu.Unlock()
	case "model/rerouted":
		if to := asString(params["toModel"]); to != "" {
			c.mu.Lock()
			c.model = to
			c.mu.Unlock()
			c.host.SetMeta(core.ChatMeta{Model: to})
		}
	case "error":
		// One the server is retrying on its own isn't the user's problem yet.
		if params["willRetry"] == true {
			return
		}
		turn := asString(params["turnId"])
		id := "codex-error:" + turn
		if turn == "" {
			id = "codex:" + shortID()
		}
		c.mu.Lock()
		limits := c.limits
		c.mu.Unlock()
		c.host.UpsertItem(errorNotice(id, asRecord(params["error"]), limits))
	case "warning", "configWarning", "deprecationNotice":
		text := asString(params["message"])
		if text == "" {
			text = asString(params["summary"])
		}
		if text == "" {
			return
		}
		// Said while the thread opens, it only matters if it does open.
		c.mu.Lock()
		if !c.started {
			c.early = append(c.early, text)
			c.mu.Unlock()
			return
		}
		c.mu.Unlock()
		c.notice("info", text)
	case "mcpServer/startupStatus/updated":
		name := asString(params["name"])
		if name == "" {
			return
		}
		row := map[string]any{"name": name, "status": mcpRowStatus(asString(params["status"]))}
		if e := asString(params["error"]); e != "" {
			row["error"] = e
		}
		c.mu.Lock()
		c.mcpStatus[name] = row
		c.mu.Unlock()
	case "serverRequest/resolved":
		key := fmt.Sprint(params["requestId"])
		c.mu.Lock()
		g := c.waiting[key]
		delete(c.waiting, key)
		c.mu.Unlock()
		if g != nil {
			g.silent.Store(true)
			g.abort()
		}
	}
}

func mcpRowStatus(s string) string {
	switch s {
	case "ready":
		return "connected"
	case "starting":
		return "pending"
	case "failed":
		return "failed"
	default:
		return s
	}
}

func (c *connection) onItem(method string, raw any) {
	// The user's own message is already on the timeline, put there when it
	// was sent.
	item, ok := toItem(raw, false)
	if !ok {
		return
	}
	c.mu.Lock()
	output := c.streamed[item.ID]
	if method == "item/completed" {
		delete(c.streamed, item.ID)
		delete(c.summaryPart, item.ID)
	}
	c.mu.Unlock()
	// A command's output streams in before the item that carries it
	// completes; an item that starts must not wipe what has arrived.
	if item.Kind == "tool" && item.Result == "" && output != "" {
		item.Result = tail(output)
	}
	if method == "item/started" && (item.Kind == "assistant" || item.Kind == "thinking") {
		item.Streaming = true
	}
	c.upsert(item)
}

func (c *connection) onTextDelta(kind string, params map[string]any, summary bool) {
	id := asString(params["itemId"])
	if id == "" {
		return
	}
	c.mu.Lock()
	text := c.streamed[id]
	if summary {
		// Each summary part is its own paragraph.
		part, _ := asNumber(params["summaryIndex"])
		if last, seen := c.summaryPart[id]; seen && int(part) != last && text != "" {
			text += "\n\n"
		}
		c.summaryPart[id] = int(part)
	}
	text += asString(params["delta"])
	c.streamed[id] = text
	c.mu.Unlock()
	c.upsert(chat.Item{Kind: kind, ID: id, Text: text, Streaming: true})
}

func (c *connection) onExit(stderr string) {
	c.mu.Lock()
	started, closing := c.started, c.closing
	if !started {
		c.startStderr = stderr
	}
	c.mu.Unlock()
	c.exitOnce.Do(func() { close(c.exited) })
	c.abortWaiting()
	if !started {
		return
	}
	// Closed first: it says why the turn under way is over.
	defer c.host.SetWorking(false)
	if closing {
		c.host.Closed("")
		return
	}
	msg := strings.TrimSpace(stderr)
	if msg == "" {
		msg = "The agent stopped unexpectedly."
	} else if signInNeeded.MatchString(msg) {
		c.notice("error", "Sign in to the agent to continue.", fixSignIn)
	}
	c.host.Closed(msg)
}

// ── Requests from the server ────────────────────────────────────────────────

func (c *connection) isFullAccess() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return !c.opts.ReadOnly && c.permissionMode == chat.ModeFullAccess
}

func (c *connection) onRequest(id any, method string, params map[string]any) {
	switch method {
	case "item/commandExecution/requestApproval":
		if c.isFullAccess() {
			c.client().Respond(id, map[string]any{"decision": "acceptForSession"})
			return
		}
		command := asString(params["command"])
		title := "Run a command"
		if command != "" {
			title = "Run: " + command
		}
		input := map[string]any{"command": command}
		if cwd := asString(params["cwd"]); cwd != "" {
			input["cwd"] = cwd
		}
		c.ask(id, chat.Approval{
			ID:             approvalID("run", params),
			ToolName:       "Bash",
			Title:          title,
			Reason:         asString(params["reason"]),
			Input:          input,
			CanAlwaysAllow: true,
		}, decision, map[string]any{"decision": "cancel"})
	case "item/fileChange/requestApproval":
		// A read-only chat's sandbox can't write; asking to is refused.
		if c.opts.ReadOnly {
			c.client().Respond(id, map[string]any{"decision": "decline"})
			return
		}
		if c.isFullAccess() {
			c.client().Respond(id, map[string]any{"decision": "acceptForSession"})
			return
		}
		c.mu.Lock()
		item, ok := c.items[asString(params["itemId"])]
		c.mu.Unlock()
		title := "Change files"
		input := map[string]any{}
		if ok && item.Kind == "tool" {
			if item.Summary != "" {
				title = "Edit: " + item.Summary
			}
			if in, isMap := item.Input.(map[string]any); isMap {
				for k, v := range in {
					input[k] = v
				}
			}
			if item.Diff != "" {
				input["diff"] = item.Diff
			}
		}
		if root := asString(params["grantRoot"]); root != "" {
			input["grantRoot"] = root
		}
		c.ask(id, chat.Approval{
			ID:             approvalID("edit", params),
			ToolName:       "Edit",
			Title:          title,
			Reason:         asString(params["reason"]),
			Input:          input,
			CanAlwaysAllow: true,
		}, decision, map[string]any{"decision": "cancel"})
	case "item/permissions/requestApproval":
		c.askPermissions(id, params)
	case "item/tool/requestUserInput":
		c.askQuestions(id, params)
	case "mcpServer/elicitation/request":
		c.askElicitation(id, params)
	default:
		c.client().Reject(id, "Not supported here: "+method)
	}
}

func approvalID(kind string, params map[string]any) string {
	id := "codex-" + kind + ":" + asString(params["itemId"])
	if a := asString(params["approvalId"]); a != "" {
		id += ":" + a
	}
	return id
}

// decision is the user's answer in the server's words.
func decision(resp chat.ApprovalResponse) any {
	switch resp.Decision {
	case "allow-always":
		return map[string]any{"decision": "acceptForSession"}
	case "allow", "submit":
		return map[string]any{"decision": "accept"}
	default:
		return map[string]any{"decision": "decline"}
	}
}

// ask puts an approval to the user and answers the server with what they
// said, or with cancelled when the turn ends first.
func (c *connection) ask(id any, approval chat.Approval, answer func(chat.ApprovalResponse) any, cancelled any) {
	g := &gate{ch: make(chan struct{})}
	key := fmt.Sprint(id)
	c.mu.Lock()
	c.waiting[key] = g
	c.mu.Unlock()
	go func() {
		resp, err := c.host.RequestApproval(approval, g.ch)
		c.mu.Lock()
		if c.waiting[key] == g {
			delete(c.waiting, key)
		}
		c.mu.Unlock()
		if g.silent.Load() {
			return
		}
		rpc := c.client()
		if err != nil || g.aborted() {
			rpc.Respond(id, cancelled)
			return
		}
		rpc.Respond(id, answer(resp))
	}()
}

func (c *connection) askPermissions(id any, params map[string]any) {
	asked := asRecord(params["permissions"])
	granted := map[string]any{}
	parts := []string{}
	if net := asRecord(asked["network"]); len(net) > 0 {
		granted["network"] = net
		parts = append(parts, "network access")
	}
	if fs := asRecord(asked["fileSystem"]); len(fs) > 0 {
		granted["fileSystem"] = fs
		parts = append(parts, "access to more files")
	}
	if c.isFullAccess() {
		c.client().Respond(id, map[string]any{"permissions": granted, "scope": "session"})
		return
	}
	title := "Allow more access"
	if len(parts) > 0 {
		title = "Allow " + strings.Join(parts, " and ")
	}
	c.ask(id, chat.Approval{
		ID:             approvalID("access", params),
		ToolName:       "Permissions",
		Title:          title,
		Reason:         asString(params["reason"]),
		Input:          asked,
		CanAlwaysAllow: true,
	}, func(resp chat.ApprovalResponse) any {
		switch resp.Decision {
		case "allow-always":
			return map[string]any{"permissions": granted, "scope": "session"}
		case "allow", "submit":
			return map[string]any{"permissions": granted, "scope": "turn"}
		default:
			return map[string]any{"permissions": map[string]any{}, "scope": "turn"}
		}
	}, map[string]any{"permissions": map[string]any{}, "scope": "turn"})
}

func (c *connection) askQuestions(id any, params map[string]any) {
	asked := []map[string]any{}
	questions := []chat.Question{}
	for _, q := range asArray(params["questions"]) {
		entry := asRecord(q)
		asked = append(asked, entry)
		question := chat.Question{
			Question: asString(entry["question"]),
			Header:   asString(entry["header"]),
			Options:  []chat.QuestionOption{},
		}
		for _, o := range asArray(entry["options"]) {
			opt := asRecord(o)
			question.Options = append(question.Options, chat.QuestionOption{
				Label: asString(opt["label"]), Description: asString(opt["description"]),
			})
		}
		questions = append(questions, question)
	}
	itemID := asString(params["itemId"])
	c.ask(id, chat.Approval{
		ID:        "codex-question:" + itemID,
		ToolName:  "AskUserQuestion",
		Title:     "The agent has a question",
		Input:     map[string]any{"questions": questions},
		Questions: questions,
	}, func(resp chat.ApprovalResponse) any {
		given := map[string]string{}
		if resp.Decision == "answer" || resp.Decision == "submit" {
			given = resp.Answers
		}
		// Answers come back by the question's wording; the server wants
		// them by its id.
		answers := map[string]any{}
		for _, q := range asked {
			list := []string{}
			if a := given[asString(q["question"])]; a != "" {
				list = append(list, a)
			}
			answers[asString(q["id"])] = map[string]any{"answers": list}
		}
		// The exchange goes into the conversation; the server keeps no item
		// of its own for it.
		if len(given) > 0 {
			c.host.UpsertItem(chat.Item{
				Kind: "tool", ID: "question:" + itemID, Name: "AskUserQuestion",
				Input: map[string]any{"questions": questions}, Status: "done", Answers: given,
			})
		}
		return map[string]any{"answers": answers}
	}, map[string]any{"answers": map[string]any{}})
}

// askElicitation shows a tool server's request for input as a form (or a
// link to open), and sends back what the user filled in.
func (c *connection) askElicitation(id any, params map[string]any) {
	form := &chat.Form{Fields: []chat.FormField{}}
	if asString(params["mode"]) == "url" {
		form.URL = asString(params["url"])
	} else {
		schema := asRecord(params["requestedSchema"])
		required := map[string]bool{}
		for _, r := range asArray(schema["required"]) {
			required[asString(r)] = true
		}
		for name, p := range asRecord(schema["properties"]) {
			prop := asRecord(p)
			label := asString(prop["title"])
			if label == "" {
				label = name
			}
			field := chat.FormField{ID: name, Label: label, Required: required[name]}
			if d, ok := prop["default"]; ok && d != nil {
				field.Value = fmt.Sprint(d)
			}
			for _, e := range asArray(prop["enum"]) {
				field.Options = append(field.Options, fmt.Sprint(e))
			}
			for _, e := range asArray(prop["oneOf"]) {
				if v := asString(asRecord(e)["const"]); v != "" {
					field.Options = append(field.Options, v)
				}
			}
			form.Fields = append(form.Fields, field)
		}
		sortFields(form.Fields)
	}
	server := asString(params["serverName"])
	title := asString(params["message"])
	if title == "" {
		title = "A tool needs more information"
	}
	c.ask(id, chat.Approval{
		ID:       "codex-form:" + server + ":" + fmt.Sprint(id),
		ToolName: "mcp__" + server,
		Title:    title,
		Form:     form,
	}, func(resp chat.ApprovalResponse) any {
		switch resp.Decision {
		case "submit", "allow", "allow-always":
			var content any
			if form.URL == "" {
				content = resp.Values
				if content == nil {
					content = map[string]any{}
				}
			}
			return map[string]any{"action": "accept", "content": content, "_meta": nil}
		default:
			return map[string]any{"action": "decline", "content": nil, "_meta": nil}
		}
	}, map[string]any{"action": "cancel", "content": nil, "_meta": nil})
}

func sortFields(fields []chat.FormField) {
	// Required first, then by name, so the form reads the same every time.
	for i := 1; i < len(fields); i++ {
		for j := i; j > 0 && lessField(fields[j], fields[j-1]); j-- {
			fields[j], fields[j-1] = fields[j-1], fields[j]
		}
	}
}

func lessField(a, b chat.FormField) bool {
	if a.Required != b.Required {
		return a.Required
	}
	return a.ID < b.ID
}

// ── To the server ───────────────────────────────────────────────────────────

// AcceptsAttachment: the app server takes images; it has no input for PDFs.
func (c *connection) AcceptsAttachment(mediaType string) bool {
	return mediaType != chat.MediaTypePDF
}

func (c *connection) toInput(text string, images []core.ChatImage) []any {
	input := []any{map[string]any{"type": "text", "text": text, "text_elements": []any{}}}
	dropped := 0
	for _, image := range images {
		if image.MediaType == "application/pdf" || image.Data == "" {
			dropped++
			continue
		}
		url := image.Data
		if !strings.HasPrefix(url, "data:") {
			mt := image.MediaType
			if mt == "" {
				mt = "image/png"
			}
			url = "data:" + mt + ";base64," + image.Data
		}
		input = append(input, map[string]any{"type": "image", "url": url})
	}
	if dropped > 0 {
		c.notice("info", "This agent can’t read PDFs sent this way, so the PDF was left out.")
	}
	return input
}

// startTurn runs one turn with the mode, model and effort as they are now.
func (c *connection) startTurn(input []any) {
	c.host.SetWorking(true)
	c.mu.Lock()
	p := policyForOpts(c.permissionMode, c.opts.ReadOnly)
	params := map[string]any{
		"threadId":          c.threadID,
		"input":             input,
		"approvalPolicy":    p.approval,
		"approvalsReviewer": p.reviewer,
		"sandboxPolicy":     p.sandboxPolicy,
	}
	if c.model != "" {
		params["model"] = c.model
	}
	if c.effort != "" {
		params["effort"] = c.effort
	}
	if c.tier != "" {
		params["serviceTier"] = c.tier
	}
	rpc := c.rpc
	c.mu.Unlock()
	go func() {
		started, err := rpc.Request("turn/start", params)
		if err != nil {
			c.mu.Lock()
			closing := c.closing
			c.mu.Unlock()
			if !closing {
				item := errorNotice("codex:"+shortID(), map[string]any{"message": "Couldn’t send that to the agent.\n" + err.Error()}, nil)
				c.host.UpsertItem(item)
			}
			c.turnEnded("")
			return
		}
		id := asString(asRecord(started["turn"])["id"])
		c.mu.Lock()
		stop := false
		if id != "" && c.turnActive && c.turnID == "" && id != c.lastTurnID {
			c.turnID = id
			stop = c.stopRequested
			c.stopRequested = false
		}
		c.mu.Unlock()
		if stop {
			c.interruptTurn(id)
		}
	}()
}

func (c *connection) Send(text string, images []core.ChatImage, interruptCurrent bool) {
	input := c.toInput(text, images)
	c.mu.Lock()
	if c.turnActive {
		turnID := c.turnID
		if interruptCurrent && turnID != "" {
			threadID := c.threadID
			c.mu.Unlock()
			// Into the turn that is running.
			go c.steer(threadID, turnID, input)
			return
		}
		if interruptCurrent {
			c.queue = append([][]any{input}, c.queue...)
		} else {
			c.queue = append(c.queue, input)
		}
		c.mu.Unlock()
		return
	}
	c.turnActive = true
	c.mu.Unlock()
	c.startTurn(input)
}

// MidTurnChanges: mode, model and effort go with the start of a turn, never
// with a message steered into one.
func (c *connection) MidTurnChanges() chat.MidTurnChanges { return chat.MidTurnChanges{} }

// CanSteer: a message sent mid-turn joins the turn under way.
func (c *connection) CanSteer() bool { return true }

// steer adds to the running turn; a turn that can't take it (a review, a
// compaction) is stopped and the message goes next.
func (c *connection) steer(threadID, turnID string, input []any) {
	_, err := c.client().Request("turn/steer", map[string]any{
		"threadId": threadID, "input": input, "expectedTurnId": turnID,
	})
	if err == nil {
		return
	}
	c.mu.Lock()
	running := c.turnActive
	if running {
		c.queue = append([][]any{input}, c.queue...)
	}
	c.mu.Unlock()
	if running {
		c.interruptTurn(turnID)
		return
	}
	c.mu.Lock()
	c.turnActive = true
	c.mu.Unlock()
	c.startTurn(input)
}

func (c *connection) interruptTurn(turnID string) error {
	c.mu.Lock()
	threadID := c.threadID
	c.mu.Unlock()
	_, err := c.client().Request("turn/interrupt", map[string]any{"threadId": threadID, "turnId": turnID})
	return err
}

func (c *connection) Interrupt() error {
	c.mu.Lock()
	c.queue = nil
	active, turnID := c.turnActive, c.turnID
	if active && turnID == "" {
		c.stopRequested = true
	}
	c.mu.Unlock()
	c.abortWaiting()
	if !active {
		c.host.SetWorking(false)
		return nil
	}
	if turnID == "" {
		return nil
	}
	if err := c.interruptTurn(turnID); err != nil {
		c.mu.Lock()
		stillRunning := c.turnActive && c.turnID == turnID
		c.mu.Unlock()
		if stillRunning {
			return err
		}
	}
	return nil
}

// The mode, model and effort ride on the next turn; there is nothing to
// tell the server in between.

func (c *connection) SetPermissionMode(mode string) error {
	mode = chat.NormalizePermissionMode(mode)
	c.mu.Lock()
	c.permissionMode = mode
	c.mu.Unlock()
	c.host.SetMeta(core.ChatMeta{PermissionMode: mode})
	return nil
}

func (c *connection) SetModel(model string) error {
	c.mu.Lock()
	c.model = model
	c.mu.Unlock()
	if model != "" {
		c.host.SetMeta(core.ChatMeta{Model: model})
	}
	return nil
}

func (c *connection) SetEffort(effort string) error {
	c.mu.Lock()
	c.effort = effort
	c.mu.Unlock()
	return nil
}

// SetBoosts: its one boost is a faster tier.
func (c *connection) SetBoosts(boosts chat.Boosts) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if boosts.Speed == "" && c.tier != "" {
		boosts.Speed = standardTier
	}
	c.tier = boosts.Speed
	return nil
}

func (c *connection) ListModels() ([]core.ChatModel, error) {
	c.mu.Lock()
	if c.models != nil && time.Since(c.modelsFetched) < modelsKept {
		out := append([]core.ChatModel(nil), c.models...)
		c.mu.Unlock()
		return out, nil
	}
	c.mu.Unlock()
	out := []core.ChatModel{}
	cursor := ""
	for page := 0; page < 10; page++ {
		params := map[string]any{}
		if cursor != "" {
			params["cursor"] = cursor
		}
		listed, err := c.client().Request("model/list", params)
		if err != nil {
			return nil, err
		}
		for _, raw := range asArray(listed["data"]) {
			if m, ok := toModel(raw); ok {
				out = append(out, m)
			}
		}
		cursor = asString(listed["nextCursor"])
		if cursor == "" {
			break
		}
	}
	c.mu.Lock()
	c.models = out
	c.modelsFetched = time.Now()
	c.mu.Unlock()
	return append([]core.ChatModel(nil), out...), nil
}

// ReadContext: this agent reports what its last request sent and got back,
// not what each part of the conversation costs, so that is the breakdown.
func (c *connection) ReadContext() (*chat.ContextBreakdown, error) {
	c.mu.Lock()
	usage, model := c.lastUsage, c.model
	c.mu.Unlock()
	last := asRecord(usage["last"])
	count := func(key string) int {
		n, _ := asNumber(last[key])
		return int(n)
	}
	window, _ := asNumber(usage["modelContextWindow"])
	used, size, cached := count("totalTokens"), int(window), count("cachedInputTokens")
	if size <= 0 {
		return nil, nil
	}
	return &chat.ContextBreakdown{Used: used, Max: size, Model: model, Rows: chat.NonEmptyRows(
		chat.ContextRow{Label: "Conversation so far (reused)", Tokens: cached, Kind: "used"},
		chat.ContextRow{Label: "New since the last request", Tokens: count("inputTokens") - cached, Kind: "used"},
		chat.ContextRow{Label: "Latest reply", Tokens: count("outputTokens"), Kind: "used"},
		chat.ContextRow{Label: "Free space", Tokens: size - used, Kind: "free"},
	)}, nil
}

// ListCommands is empty: its "/" commands belong to its terminal interface.
func (c *connection) ListCommands() ([]core.ChatCommand, error) {
	return []core.ChatCommand{}, nil
}

// MCPServers lists the conversation's MCP servers with what the server last
// said about each starting up.
func (c *connection) MCPServers() ([]map[string]any, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := []map[string]any{}
	seen := map[string]bool{}
	for _, s := range c.opts.MCPServers {
		name := strings.TrimSpace(asString(s["name"]))
		if name == "" || seen[name] {
			continue
		}
		seen[name] = true
		row := map[string]any{"name": name, "status": "pending"}
		if known := c.mcpStatus[name]; known != nil {
			for k, v := range known {
				row[k] = v
			}
		}
		out = append(out, row)
	}
	for name, known := range c.mcpStatus {
		if seen[name] {
			continue
		}
		row := map[string]any{}
		for k, v := range known {
			row[k] = v
		}
		out = append(out, row)
	}
	return out, nil
}

// ReconnectMCP is not offered for one server; reopening the chat restarts
// them all.
func (c *connection) ReconnectMCP(string) error {
	return core.ErrMCPReconnectUnsupported
}

func (c *connection) Close() {
	c.mu.Lock()
	c.closing = true
	c.queue = nil
	rpc := c.rpc
	c.mu.Unlock()
	c.abortWaiting()
	if rpc != nil {
		rpc.Close()
	}
}
