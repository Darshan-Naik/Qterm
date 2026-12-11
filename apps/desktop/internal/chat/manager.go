package chat

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const flushInterval = 40 * time.Millisecond

// Emitter pushes chat events to the UI (typically Wails EventsEmit).
type Emitter func(Event)

// DeliverPrompt sends text into a live agent session (PTY or headless).
type DeliverPrompt func(sessionID, prompt string) error

// Manager owns per-session chat timelines.
type Manager struct {
	mu       sync.Mutex
	chats    map[string]*chat
	emit     Emitter
	deliver  DeliverPrompt
	dirty    map[string]map[string]Item
	flushing *time.Timer
}

type chat struct {
	sessionID  string
	items      []Item
	index      map[string]int
	working    bool
	mode       string
	model      string
	suggestion string
	err        string
	activity   string
	turnStart  time.Time
	lastPrompt string
	canRetry   bool
	thinkID    string
	toolID     string
	permID     string
	planID     string
}

// NewManager builds a chat manager.
func NewManager(emit Emitter, deliver DeliverPrompt) *Manager {
	return &Manager{
		chats:  make(map[string]*chat),
		emit:   emit,
		deliver: deliver,
		dirty:  make(map[string]map[string]Item),
	}
}

func (m *Manager) get(sessionID string) *chat {
	c, ok := m.chats[sessionID]
	if !ok {
		c = &chat{
			sessionID: sessionID,
			items:     nil,
			index:     make(map[string]int),
			mode:      ModeAsk,
		}
		m.chats[sessionID] = c
	}
	return c
}

func (c *chat) snapshot() State {
	items := make([]Item, len(c.items))
	copy(items, c.items)
	return State{
		SessionID:      c.sessionID,
		Items:          items,
		Working:        c.working,
		PermissionMode: c.mode,
		Model:          c.model,
		Suggestion:     c.suggestion,
		Error:          c.err,
		CanRetry:       c.canRetry && c.lastPrompt != "",
		Activity:       c.activity,
	}
}

// Snapshot returns current state (empty items if never used).
func (m *Manager) Snapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).snapshot()
}

// Send appends a user message and delivers the prompt to the agent.
func (m *Manager) Send(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	m.mu.Lock()
	c := m.get(sessionID)
	id := shortID()
	item := Item{Kind: "user", ID: id, Text: prompt}
	c.index[id] = len(c.items)
	c.items = append(c.items, item)
	c.working = true
	c.canRetry = false
	c.lastPrompt = prompt
	c.turnStart = time.Now()
	c.err = ""
	c.activity = "thinking"
	c.thinkID = ""
	c.toolID = ""
	c.permID = ""
	m.markDirty(sessionID, item)
	m.ensureThinkingLocked(c)
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, prompt); err != nil {
		m.failTurn(sessionID, id, err.Error())
		return err
	}
	return nil
}

// Retry resends the last user prompt after a stop or error.
func (m *Manager) Retry(sessionID string) error {
	m.mu.Lock()
	c := m.get(sessionID)
	prompt := strings.TrimSpace(c.lastPrompt)
	if prompt == "" {
		m.mu.Unlock()
		return errf("Nothing to retry.")
	}
	m.mu.Unlock()
	return m.Send(sessionID, prompt)
}

// SetPermissionMode updates the session mode and notifies the UI.
func (m *Manager) SetPermissionMode(sessionID, mode string) State {
	mode = NormalizePermissionMode(mode)
	m.mu.Lock()
	c := m.get(sessionID)
	c.mode = mode
	notice := Item{
		Kind: "notice",
		ID:   "mode-" + shortID(),
		Text: permissionNotice(mode),
	}
	c.index[notice.ID] = len(c.items)
	c.items = append(c.items, notice)
	m.markDirty(sessionID, notice)
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
	m.scheduleFlush()
	return st
}

// SetModel updates the session model and notifies the UI.
func (m *Manager) SetModel(sessionID, model string) State {
	model = strings.TrimSpace(model)
	m.mu.Lock()
	c := m.get(sessionID)
	c.model = model
	label := model
	if label == "" {
		label = "Default"
	}
	notice := Item{
		Kind: "notice",
		ID:   "model-" + shortID(),
		Text: "Model: " + label,
	}
	c.index[notice.ID] = len(c.items)
	c.items = append(c.items, notice)
	m.markDirty(sessionID, notice)
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
	m.scheduleFlush()
	return st
}

// RespondPermission resolves a pending permission card.
func (m *Manager) RespondPermission(sessionID, itemID string, approved bool) error {
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "permission" {
		m.mu.Unlock()
		return errf("No permission prompt to answer.")
	}
	if approved {
		it.Status = "approved"
	} else {
		it.Status = "denied"
	}
	it.Streaming = false
	c.items[c.index[itemID]] = it
	if c.permID == itemID {
		c.permID = ""
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return nil
}

// ObserveAgent turns hook animate payloads into streaming cards.
func (m *Manager) ObserveAgent(sessionID, intentType string, payload map[string]any) {
	if sessionID == "" || intentType != "animate" {
		return
	}
	state, _ := payload["state"].(string)
	tool, _ := payload["tool"].(string)
	summary, _ := payload["summary"].(string)
	phase, _ := payload["phase"].(string)
	steps := planStepsFromPayload(payload["planSteps"])

	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	c.activity = state

	switch state {
	case "thinking", "tool_use", "editing", "running", "searching", "connecting", "background":
		c.working = true
		c.canRetry = false
		c.err = ""
		if tool != "" && (phase == "pre" || phase == "") {
			m.upsertToolLocked(c, tool, summary, "running")
			m.finishThinkingLocked(c)
		} else if tool != "" && phase == "error" {
			m.upsertToolLocked(c, tool, summary, "error")
		} else if tool != "" && phase == "post" {
			m.upsertToolLocked(c, tool, summary, "done")
		} else if state == "thinking" {
			m.ensureThinkingLocked(c)
		}
		if len(steps) > 0 {
			m.upsertPlanLocked(c, steps)
		}
		m.scheduleFlush()
	case "action_required":
		c.working = false
		c.canRetry = c.lastPrompt != ""
		m.finishThinkingLocked(c)
		if tool != "" {
			m.upsertToolLocked(c, tool, summary, "pending")
		}
		m.upsertPermissionLocked(c, tool, summary)
		if len(steps) > 0 {
			m.upsertPlanLocked(c, steps)
		}
		m.scheduleFlush()
	case "none", "task_complete", "idle":
		c.working = false
		c.canRetry = c.lastPrompt != ""
		c.activity = ""
		if !c.turnStart.IsZero() {
			for i := len(c.items) - 1; i >= 0; i-- {
				if c.items[i].Kind == "user" {
					c.items[i].DurationMs = time.Since(c.turnStart).Milliseconds()
					m.markDirty(sessionID, c.items[i])
					break
				}
			}
			c.turnStart = time.Time{}
		}
		m.finishThinkingLocked(c)
		c.thinkID = "" // end of turn: next prompt gets a fresh thinking card
		m.finishRunningToolsLocked(c)
		if tool != "" && phase == "post" {
			m.upsertToolLocked(c, tool, summary, "done")
		}
		if len(steps) > 0 {
			m.upsertPlanLocked(c, steps)
		}
		m.scheduleFlush()
	}
}

// UpsertItem adds or replaces a timeline item (from hooks / adapters).
func (m *Manager) UpsertItem(sessionID string, item Item) {
	if sessionID == "" || item.ID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	if i, ok := c.index[item.ID]; ok {
		c.items[i] = item
	} else {
		c.index[item.ID] = len(c.items)
		c.items = append(c.items, item)
	}
	m.markDirty(sessionID, item)
	m.scheduleFlush()
}

// SetPermissionMode stores the agent permission mode for the session.
func (m *Manager) SetPermissionMode(sessionID, mode string) {
	mode = strings.TrimSpace(mode)
	if sessionID == "" || mode == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.mode = mode
	m.mu.Unlock()
}

// SetModel stores the selected model label/id for the session.
func (m *Manager) SetModel(sessionID, model string) {
	model = strings.TrimSpace(model)
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.model = model
	m.mu.Unlock()
}

// SetWorking updates the turn flag.
func (m *Manager) SetWorking(sessionID string, working bool) {
	m.mu.Lock()
	c := m.get(sessionID)
	c.working = working
	if !working {
		c.canRetry = c.lastPrompt != ""
		c.activity = ""
		if !c.turnStart.IsZero() {
			for i := len(c.items) - 1; i >= 0; i-- {
				if c.items[i].Kind == "user" {
					c.items[i].DurationMs = time.Since(c.turnStart).Milliseconds()
					m.markDirty(sessionID, c.items[i])
					break
				}
			}
			c.turnStart = time.Time{}
		}
		m.finishThinkingLocked(c)
		c.thinkID = ""
		m.finishRunningToolsLocked(c)
	} else {
		c.canRetry = false
	}
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
}

// AppendAssistant grows or starts an assistant message (streamed text).
func (m *Manager) AppendAssistant(sessionID, itemID, text string) {
	if sessionID == "" || itemID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	if i, ok := c.index[itemID]; ok {
		it := c.items[i]
		it.Text = text
		it.Streaming = true
		c.items[i] = it
		m.markDirty(sessionID, it)
	} else {
		it := Item{Kind: "assistant", ID: itemID, Text: text, Streaming: true}
		c.index[itemID] = len(c.items)
		c.items = append(c.items, it)
		m.markDirty(sessionID, it)
	}
	m.finishThinkingLocked(c)
	m.scheduleFlush()
}

// MarkInterrupted records that the user stopped the turn.
func (m *Manager) MarkInterrupted(sessionID string) {
	m.mu.Lock()
	c := m.get(sessionID)
	c.working = false
	c.canRetry = c.lastPrompt != ""
	c.activity = ""
	c.err = ""
	m.finishThinkingLocked(c)
	c.thinkID = ""
	m.finishRunningToolsLocked(c)
	notice := Item{Kind: "notice", ID: "stop-" + shortID(), Text: "Stopped. You can retry the last message."}
	c.index[notice.ID] = len(c.items)
	c.items = append(c.items, notice)
	m.markDirty(sessionID, notice)
	working := false
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
}

// Clear removes a session's chat state.
func (m *Manager) Clear(sessionID string) {
	m.mu.Lock()
	delete(m.chats, sessionID)
	delete(m.dirty, sessionID)
	m.mu.Unlock()
	m.emitEvent(Event{Type: "cleared", SessionID: sessionID})
}

// IsActive reports whether the session has chat state.
func (m *Manager) IsActive(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.chats[sessionID]
	return ok
}

// ItemsForHandoff returns items suitable for a conversation brief.
func (m *Manager) ItemsForHandoff(sessionID string) []Item {
	st := m.Snapshot(sessionID)
	return st.Items
}

// CloneTimeline copies the source session's chat items into dest (for forks).
// Dest starts empty; working/error flags are not copied.
func (m *Manager) CloneTimeline(fromID, toID string) {
	fromID = strings.TrimSpace(fromID)
	toID = strings.TrimSpace(toID)
	if fromID == "" || toID == "" || fromID == toID {
		return
	}
	m.mu.Lock()
	src, ok := m.chats[fromID]
	if !ok || len(src.items) == 0 {
		m.mu.Unlock()
		return
	}
	items := make([]Item, len(src.items))
	copy(items, src.items)
	index := make(map[string]int, len(items))
	for i, it := range items {
		index[it.ID] = i
	}
	dest := &chat{
		sessionID: toID,
		items:     items,
		index:     index,
		mode:      src.mode,
		model:     src.model,
	}
	m.chats[toID] = dest
	st := State{
		SessionID:      toID,
		Items:          items,
		PermissionMode: dest.mode,
		Model:          dest.model,
	}
	m.mu.Unlock()
	m.emitEvent(Event{Type: "state", SessionID: toID, State: &st})
}

// PermissionMode returns the current mode for a session.
func (m *Manager) PermissionMode(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).mode
}

// Model returns the current model for a session.
func (m *Manager) Model(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).model
}

func (m *Manager) failTurn(sessionID, userID, msg string) {
	m.mu.Lock()
	c := m.get(sessionID)
	c.working = false
	c.canRetry = c.lastPrompt != ""
	c.err = msg
	c.activity = ""
	m.finishThinkingLocked(c)
	errItem := Item{Kind: "error", ID: "err-" + userID, Text: msg}
	c.index[errItem.ID] = len(c.items)
	c.items = append(c.items, errItem)
	m.markDirty(sessionID, errItem)
	m.mu.Unlock()
	falseWorking := false
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &falseWorking})
	m.emitEvent(Event{Type: "error", SessionID: sessionID, Error: msg})
	m.scheduleFlush()
}

func (m *Manager) itemByID(c *chat, id string) (Item, bool) {
	i, ok := c.index[id]
	if !ok || i < 0 || i >= len(c.items) {
		return Item{}, false
	}
	return c.items[i], true
}

func (m *Manager) ensureThinkingLocked(c *chat) {
	// One thinking card per turn: reopen the same id instead of stacking bubbles.
	if c.thinkID != "" {
		if i, ok := c.index[c.thinkID]; ok {
			it := c.items[i]
			if it.Status != "running" {
				it.Status = "running"
				it.Streaming = true
				it.Text = "Thinking…"
				c.items[i] = it
				m.markDirty(c.sessionID, it)
			}
			return
		}
	}
	c.thinkID = "think-" + shortID()
	it := Item{Kind: "thinking", ID: c.thinkID, Text: "Thinking…", Status: "running", Streaming: true}
	c.index[c.thinkID] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
}

func (m *Manager) finishThinkingLocked(c *chat) {
	if c.thinkID == "" {
		return
	}
	if i, ok := c.index[c.thinkID]; ok {
		it := c.items[i]
		if it.Status == "running" {
			it.Status = "done"
			it.Streaming = false
			if it.Text == "Thinking…" {
				it.Text = "Thought"
			}
			c.items[i] = it
			m.markDirty(c.sessionID, it)
		}
	}
	// Keep thinkID so the next thinking phase reuses this card.
}

func (m *Manager) upsertToolLocked(c *chat, name, summary, status string) {
	id := c.toolID
	if id == "" || status == "running" {
		// New running tool gets a fresh card; completed tools update the latest matching name when possible.
		if status == "running" {
			id = "tool-" + shortID()
			c.toolID = id
		} else if id == "" {
			id = "tool-" + shortID()
		}
	}
	it := Item{
		Kind:      "tool",
		ID:        id,
		Name:      displayToolName(name),
		Summary:   summary,
		Status:    status,
		Streaming: status == "running",
	}
	if i, ok := c.index[id]; ok {
		prev := c.items[i]
		if it.Name == "" {
			it.Name = prev.Name
		}
		if it.Summary == "" {
			it.Summary = prev.Summary
		}
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
	if status != "running" {
		c.toolID = ""
	}
}

func (m *Manager) finishRunningToolsLocked(c *chat) {
	for i := range c.items {
		it := c.items[i]
		if it.Kind == "tool" && it.Status == "running" {
			it.Status = "done"
			it.Streaming = false
			c.items[i] = it
			m.markDirty(c.sessionID, it)
		}
	}
	c.toolID = ""
}

func (m *Manager) upsertPermissionLocked(c *chat, tool, summary string) {
	id := c.permID
	if id == "" {
		id = "perm-" + shortID()
		c.permID = id
	}
	text := "Agent needs your approval"
	if tool != "" {
		text = displayToolName(tool) + " needs approval"
	}
	it := Item{
		Kind:      "permission",
		ID:        id,
		Name:      displayToolName(tool),
		Summary:   summary,
		Text:      text,
		Status:    "pending",
		Streaming: true,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
}

func (m *Manager) upsertPlanLocked(c *chat, steps []PlanStep) {
	id := c.planID
	if id == "" {
		id = "plan-" + shortID()
		c.planID = id
	}
	it := Item{
		Kind:   "plan",
		ID:     id,
		Name:   "Plan",
		Status: planStatus(steps),
		Steps:  steps,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
}

func (m *Manager) markDirty(sessionID string, item Item) {
	bag, ok := m.dirty[sessionID]
	if !ok {
		bag = make(map[string]Item)
		m.dirty[sessionID] = bag
	}
	bag[item.ID] = item
}

func (m *Manager) scheduleFlush() {
	if m.flushing != nil {
		return
	}
	m.flushing = time.AfterFunc(flushInterval, m.flush)
}

func (m *Manager) flush() {
	m.mu.Lock()
	m.flushing = nil
	batch := m.dirty
	m.dirty = make(map[string]map[string]Item)
	m.mu.Unlock()
	for sid, bag := range batch {
		for _, item := range bag {
			it := item
			m.emitEvent(Event{Type: "item", SessionID: sid, Item: &it})
		}
	}
}

func (m *Manager) emitEvent(ev Event) {
	if m.emit != nil {
		m.emit(ev)
	}
}

func (m *Manager) emitState(sessionID string, st State) {
	cp := st
	m.emitEvent(Event{Type: "state", SessionID: sessionID, State: &cp})
}

func shortID() string {
	id := uuid.NewString()
	if len(id) > 12 {
		id = id[:12]
	}
	return id
}

func permissionNotice(mode string) string {
	switch mode {
	case ModeAcceptEdits:
		return "Permission mode: accept edits"
	case ModePlan:
		return "Permission mode: plan"
	case ModeAuto:
		return "Permission mode: auto"
	case ModeFullAccess:
		return "Permission mode: full access"
	default:
		return "Permission mode: ask"
	}
}

func displayToolName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return "Tool"
	}
	return name
}

func planStatus(steps []PlanStep) string {
	if len(steps) == 0 {
		return "pending"
	}
	done := 0
	active := false
	for _, s := range steps {
		switch strings.ToLower(s.Status) {
		case "completed", "done":
			done++
		case "in_progress", "running":
			active = true
		}
	}
	if done == len(steps) {
		return "done"
	}
	if active {
		return "running"
	}
	return "pending"
}

func planStepsFromPayload(v any) []PlanStep {
	list, ok := v.([]map[string]any)
	if !ok {
		if anyList, ok := v.([]any); ok {
			list = make([]map[string]any, 0, len(anyList))
			for _, e := range anyList {
				if m, ok := e.(map[string]any); ok {
					list = append(list, m)
				}
			}
		} else {
			return nil
		}
	}
	out := make([]PlanStep, 0, len(list))
	for i, m := range list {
		content, _ := m["content"].(string)
		if content == "" {
			continue
		}
		id, _ := m["id"].(string)
		if id == "" {
			id = fmt.Sprintf("step-%d", i+1)
		}
		status, _ := m["status"].(string)
		out = append(out, PlanStep{ID: id, Content: content, Status: status})
	}
	return out
}

type chatError string

func (e chatError) Error() string { return string(e) }

func errf(msg string) error { return chatError(msg) }
