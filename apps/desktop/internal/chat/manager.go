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

// DeliverPrompt sends text (and any attachments) into a live agent session
// (PTY or headless).
type DeliverPrompt func(sessionID, prompt string, d Delivery) error

// Manager owns per-session chat timelines.
type Manager struct {
	mu        sync.Mutex
	chats     map[string]*chat
	emit      Emitter
	deliver   DeliverPrompt
	dirty     map[string]map[string]Item
	flushing  *time.Timer
	flushMu   sync.Mutex
	sideRoute map[string]bool // sessionID → route next agent turn onto side timeline
	// providerBacked reports sessions whose agent streams its own timeline
	// (thinking, tools), so the manager adds no synthetic cards for them.
	providerBacked func(sessionID string) bool
	onTurn         func(TurnEvent)
}

// TurnEvent is a main-timeline turn starting or ending.
type TurnEvent struct {
	SessionID string
	Working   bool
	// Reply is the agent's last message in the turn that just ended.
	Reply string
}

// DeliveryError is a send the timeline already shows as failed (a recovery
// card), so user-facing callers need not report it again.
type DeliveryError struct{ Err error }

func (e *DeliveryError) Error() string { return e.Err.Error() }
func (e *DeliveryError) Unwrap() error { return e.Err }

// SetProviderCheck marks which sessions stream their own thinking and tools.
func (m *Manager) SetProviderCheck(fn func(sessionID string) bool) {
	m.mu.Lock()
	m.providerBacked = fn
	m.mu.Unlock()
}

// SetTurnObserver is told when a main timeline starts or finishes a turn.
func (m *Manager) SetTurnObserver(fn func(TurnEvent)) {
	m.mu.Lock()
	m.onTurn = fn
	m.mu.Unlock()
}

func (m *Manager) isProviderBackedLocked(sessionID string) bool {
	return m.providerBacked != nil && m.providerBacked(sessionID)
}

// turnChangeLocked returns the event to fire (outside the lock) when the
// main timeline's working flag flipped.
func (m *Manager) turnChangeLocked(c *chat, was bool) (TurnEvent, bool) {
	if c.side || c.working == was || m.onTurn == nil {
		return TurnEvent{}, false
	}
	ev := TurnEvent{SessionID: c.sessionID, Working: c.working}
	if !c.working {
		ev.Reply = lastReplyLocked(c)
	}
	return ev, true
}

func (m *Manager) fireTurn(ev TurnEvent, ok bool) {
	if !ok {
		return
	}
	m.mu.Lock()
	fn := m.onTurn
	m.mu.Unlock()
	if fn != nil {
		fn(ev)
	}
}

// lastReplyLocked is the last assistant message after the last user message.
func lastReplyLocked(c *chat) string {
	for i := len(c.items) - 1; i >= 0; i-- {
		switch c.items[i].Kind {
		case "assistant":
			return strings.TrimSpace(c.items[i].Text)
		case "user":
			return ""
		}
	}
	return ""
}

type chat struct {
	sessionID   string
	items       []Item
	index       map[string]int
	working     bool
	mode        string
	model       string
	effort      string
	suggestion  string
	err         string
	activity    string
	turnStart   time.Time
	lastPrompt  string
	canRetry    bool
	thinkID     string
	toolID      string
	permID      string
	planID      string
	contextUsed int
	contextMax  int
	nextStep    string
	side        bool // true when this timeline is a side (lookup) chat
	bgTasks     []BackgroundTask
	approvals   []Approval
	lastImages  []Image
	// Sent while the agent was busy: these go, in order, as turns end.
	queue []queuedPrompt
	// Set when the user stops a turn: the queue waits until they send again.
	queueHeld bool
	// A queued prompt is on its way out; later sends wait behind it.
	draining      bool
	canUndoRewind bool
}

// NewManager builds a chat manager.
func NewManager(emit Emitter, deliver DeliverPrompt) *Manager {
	return &Manager{
		chats:     make(map[string]*chat),
		emit:      emit,
		deliver:   deliver,
		dirty:     make(map[string]map[string]Item),
		sideRoute: make(map[string]bool),
	}
}

func (m *Manager) routeSession(sessionID string) string {
	if m.sideRoute[sessionID] {
		return sideKey(sessionID)
	}
	return sessionID
}

func (m *Manager) ensureSide(sessionID string) *chat {
	key := sideKey(sessionID)
	c, ok := m.chats[key]
	if !ok {
		c = &chat{
			sessionID: key,
			items:     nil,
			index:     make(map[string]int),
			mode:      ModeAsk,
			side:      true,
		}
		m.chats[key] = c
	}
	return c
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
		SessionID:       c.sessionID,
		Items:           items,
		Working:         c.working,
		PermissionMode:  c.mode,
		Model:           c.model,
		Effort:          c.effort,
		Suggestion:      c.suggestion,
		Error:           c.err,
		CanRetry:        c.canRetry && c.lastPrompt != "",
		Activity:        c.activity,
		ContextUsed:     c.contextUsed,
		ContextMax:      c.contextMax,
		NextStep:        c.nextStep,
		BackgroundTasks: append([]BackgroundTask(nil), c.bgTasks...),
		Approvals:       append([]Approval(nil), c.approvals...),
		Queued:          c.queuedView(),
		CanUndoRewind:   c.canUndoRewind,
	}
}

func sideKey(sessionID string) string {
	return sessionID + "\x00side"
}

// Snapshot returns current state (empty items if never used).
func (m *Manager) Snapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).snapshot()
}

// Send appends a user message and delivers the prompt to the agent.
func (m *Manager) Send(sessionID, prompt string) error {
	return m.SendWith(sessionID, prompt, Delivery{})
}

// SendWith is Send with attachments, or handed to the agent mid-turn.
func (m *Manager) SendWith(sessionID, prompt string, d Delivery) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	id := shortID()
	item := Item{Kind: "user", ID: id, Text: prompt, ImageCount: len(d.Images)}
	c.index[id] = len(c.items)
	c.items = append(c.items, item)
	c.working = true
	c.canRetry = false
	c.lastPrompt = prompt
	c.lastImages = d.Images
	c.turnStart = time.Now()
	c.err = ""
	c.activity = "thinking"
	c.thinkID = ""
	c.toolID = ""
	c.permID = ""
	c.planID = ""
	delete(m.sideRoute, sessionID) // main send owns the next agent turn
	m.markDirty(sessionID, item)
	if !m.isProviderBackedLocked(sessionID) {
		m.ensureThinkingLocked(c)
	}
	turn, fire := m.turnChangeLocked(c, was)
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
	m.fireTurn(turn, fire)

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, prompt, d); err != nil {
		m.failTurn(sessionID, id, err.Error())
		return &DeliveryError{Err: err}
	}
	return nil
}

// Retry resends the last user prompt after a stop or error.
func (m *Manager) Retry(sessionID string) error {
	m.mu.Lock()
	c := m.get(sessionID)
	prompt := strings.TrimSpace(c.lastPrompt)
	images := c.lastImages
	if prompt == "" {
		m.mu.Unlock()
		return errf("Nothing to retry.")
	}
	m.mu.Unlock()
	return m.SendWith(sessionID, prompt, Delivery{Images: images})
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

// SetEffort updates the session reasoning effort and notifies the UI.
func (m *Manager) SetEffort(sessionID, effort string) State {
	effort = strings.TrimSpace(effort)
	m.mu.Lock()
	c := m.get(sessionID)
	c.effort = effort
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return st
}

// SyncMeta silently updates permission mode, model, and effort reported by a live agent
// without appending redundant timeline notices.
func (m *Manager) SyncMeta(sessionID, mode, model, effort string) State {
	m.mu.Lock()
	c := m.get(sessionID)
	if strings.TrimSpace(mode) != "" {
		c.mode = NormalizePermissionMode(mode)
	}
	if strings.TrimSpace(model) != "" {
		c.model = strings.TrimSpace(model)
	}
	if strings.TrimSpace(effort) != "" {
		c.effort = strings.TrimSpace(effort)
	}
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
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

	var turn TurnEvent
	fire := false
	defer func() { m.fireTurn(turn, fire) }()
	m.mu.Lock()
	defer m.mu.Unlock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	was := c.working
	defer func() { turn, fire = m.turnChangeLocked(c, was) }()
	c.activity = state

	switch state {
	case "thinking", "tool_use", "editing", "running", "searching", "connecting", "background":
		c.working = true
		c.canRetry = false
		c.err = ""
		planOnly := len(steps) > 0 && isPlanTool(tool)
		if !planOnly && tool != "" && (phase == "pre" || phase == "") {
			m.upsertToolLocked(c, tool, summary, "running")
			m.finishThinkingLocked(c)
		} else if !planOnly && tool != "" && phase == "error" {
			m.upsertToolLocked(c, tool, summary, "error")
		} else if !planOnly && tool != "" && phase == "post" {
			m.upsertToolLocked(c, tool, summary, "done")
		} else if state == "thinking" {
			m.ensureThinkingLocked(c)
		}
		if len(steps) > 0 {
			m.finishThinkingLocked(c)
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
		if state == "task_complete" {
			m.upsertNextStepLocked(c, summary)
		}
		if m.sideRoute[sessionID] && (state == "none" || state == "task_complete" || state == "idle") {
			delete(m.sideRoute, sessionID)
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
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	if i, ok := c.index[item.ID]; ok {
		c.items[i] = item
	} else {
		c.index[item.ID] = len(c.items)
		c.items = append(c.items, item)
	}
	m.markDirty(c.sessionID, item)
	m.scheduleFlush()
}

// SetWorking updates the turn flag.
func (m *Manager) SetWorking(sessionID string, working bool) {
	m.mu.Lock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	was := c.working
	c.working = working
	emitType := "working"
	emitSID := sessionID
	if c.side {
		emitType = "side-working"
	}
	if !working {
		c.canRetry = c.lastPrompt != ""
		c.activity = ""
		if !c.turnStart.IsZero() {
			for i := len(c.items) - 1; i >= 0; i-- {
				if c.items[i].Kind == "user" {
					c.items[i].DurationMs = time.Since(c.turnStart).Milliseconds()
					m.markDirty(c.sessionID, c.items[i])
					break
				}
			}
			c.turnStart = time.Time{}
		}
		m.finishThinkingLocked(c)
		c.thinkID = ""
		m.finishRunningToolsLocked(c)
		if m.sideRoute[sessionID] {
			delete(m.sideRoute, sessionID)
		}
	} else {
		c.canRetry = false
	}
	turn, fire := m.turnChangeLocked(c, was)
	side := c.side
	m.mu.Unlock()
	m.emitEvent(Event{Type: emitType, SessionID: emitSID, Working: &working})
	m.scheduleFlush()
	m.fireTurn(turn, fire)
	// The turn ended: the next queued message can go.
	if !working && !side {
		m.drainQueue(sessionID)
	}
}

// AppendAssistant grows or starts an assistant message (streamed text).
func (m *Manager) AppendAssistant(sessionID, itemID, text string) {
	if sessionID == "" || itemID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	if i, ok := c.index[itemID]; ok {
		it := c.items[i]
		it.Text = text
		it.Streaming = true
		c.items[i] = it
		m.markDirty(c.sessionID, it)
	} else {
		it := Item{Kind: "assistant", ID: itemID, Text: text, Streaming: true}
		c.index[itemID] = len(c.items)
		c.items = append(c.items, it)
		m.markDirty(c.sessionID, it)
	}
	m.finishThinkingLocked(c)
	m.scheduleFlush()
}

// MarkInterrupted records that the user stopped the turn.
func (m *Manager) MarkInterrupted(sessionID string) {
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	c.working = false
	c.canRetry = c.lastPrompt != ""
	c.activity = ""
	c.err = ""
	m.finishThinkingLocked(c)
	c.thinkID = ""
	m.finishRunningToolsLocked(c)
	m.upsertRecoveryLocked(c, "Stopped", "Pick up from here, retry, or rewind the last turn.")
	turn, fire := m.turnChangeLocked(c, was)
	working := false
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
	m.fireTurn(turn, fire)
}

// SetContext stores a calm context-window meter (not a dump of contents).
func (m *Manager) SetContext(sessionID string, used, max int) {
	if sessionID == "" || max <= 0 {
		return
	}
	if used < 0 {
		used = 0
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.contextUsed = used
	c.contextMax = max
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
}

// SetSuggestion stores what the agent suggests the user say next ("" clears it).
func (m *Manager) SetSuggestion(sessionID, text string) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if c.suggestion == text {
		m.mu.Unlock()
		return
	}
	c.suggestion = text
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
}

// SetBackgroundTasks replaces the work the agent has running between turns.
func (m *Manager) SetBackgroundTasks(sessionID string, tasks []BackgroundTask) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.bgTasks = append([]BackgroundTask(nil), tasks...)
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
}

// Rewind drops the last incomplete turn (last user prompt and everything after it).
func (m *Manager) Rewind(sessionID string) error {
	m.mu.Lock()
	c := m.get(sessionID)
	cut := -1
	for i := len(c.items) - 1; i >= 0; i-- {
		if c.items[i].Kind == "user" {
			cut = i
			break
		}
	}
	if cut < 0 {
		m.mu.Unlock()
		return errf("Nothing to rewind.")
	}
	removed := c.items[cut:]
	c.items = c.items[:cut]
	c.index = make(map[string]int, len(c.items))
	for i, it := range c.items {
		c.index[it.ID] = i
	}
	for _, it := range removed {
		delete(m.dirty[sessionID], it.ID)
	}
	c.working = false
	c.canRetry = false
	c.lastPrompt = ""
	c.err = ""
	c.activity = ""
	c.thinkID = ""
	c.toolID = ""
	c.permID = ""
	c.planID = ""
	c.turnStart = time.Time{}
	notice := Item{Kind: "notice", ID: "rewind-" + shortID(), Text: "Rewound to before the last message."}
	c.index[notice.ID] = len(c.items)
	c.items = append(c.items, notice)
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return nil
}

// ContinueAfterStop nudges the agent to resume without replaying the last prompt.
func (m *Manager) ContinueAfterStop(sessionID string) error {
	return m.Send(sessionID, "Continue from where you left off.")
}

// RespondRecovery handles a recovery card action.
func (m *Manager) RespondRecovery(sessionID, itemID, action string) error {
	action = strings.TrimSpace(strings.ToLower(action))
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "recovery" {
		m.mu.Unlock()
		return errf("No recovery card to answer.")
	}
	it.Status = "done"
	it.Streaming = false
	c.items[c.index[itemID]] = it
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	switch action {
	case "retry":
		return m.Retry(sessionID)
	case "continue":
		return m.ContinueAfterStop(sessionID)
	case "rewind":
		return m.Rewind(sessionID)
	case "dismiss":
		return nil
	default:
		return errf("Unknown recovery action.")
	}
}

// SetNextStep stores a short wrap-up suggestion for the context surface.
func (m *Manager) SetNextStep(sessionID, step string) {
	step = strings.TrimSpace(step)
	m.mu.Lock()
	c := m.get(sessionID)
	c.nextStep = step
	if step != "" {
		id := "next-" + shortID()
		it := Item{Kind: "nextstep", ID: id, Name: "Next", Text: step, Status: "pending"}
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
		m.markDirty(sessionID, it)
	}
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
	m.scheduleFlush()
}

// UpsertShellCard adds or updates a runnable shell card in the timeline.
// When id is empty, reuses the latest shell card with the same command, or creates one.
func (m *Manager) UpsertShellCard(sessionID, id, command, language, status string) string {
	if sessionID == "" || command == "" {
		return ""
	}
	if language == "" {
		language = "shell"
	}
	if status == "" {
		status = "pending"
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if id == "" {
		for i := len(c.items) - 1; i >= 0; i-- {
			it := c.items[i]
			if it.Kind == "shell" && it.Code == command {
				id = it.ID
				break
			}
		}
	}
	if id == "" {
		id = "shell-" + shortID()
	}
	it := Item{
		Kind:     "shell",
		ID:       id,
		Name:     "Shell",
		Summary:  firstLine(command),
		Code:     command,
		Language: language,
		Status:   status,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return id
}

// UpsertMermaidCard adds a diagram card on the main timeline.
func (m *Manager) UpsertMermaidCard(sessionID, id, source string) {
	if sessionID == "" || strings.TrimSpace(source) == "" {
		return
	}
	if id == "" {
		id = "mermaid-" + shortID()
	}
	it := Item{
		Kind:     "mermaid",
		ID:       id,
		Name:     "Diagram",
		Code:     source,
		Language: "mermaid",
		Status:   "done",
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
}

// SideSnapshot returns the side (lookup) chat timeline for a session.
func (m *Manager) SideSnapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := sideKey(sessionID)
	c, ok := m.chats[key]
	if !ok {
		return State{SessionID: sessionID, Items: []Item{}}
	}
	st := c.snapshot()
	st.SessionID = sessionID
	return st
}

// SideSend appends a lookup-only prompt on the side timeline and delivers it.
// The delivered text asks the agent to answer without changing files.
func (m *Manager) SideSend(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	framed := "Side chat lookup only. Answer briefly. Do not edit files, run shell commands that change state, or apply patches unless I confirm in the main chat.\n\n" + prompt
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	id := shortID()
	item := Item{Kind: "user", ID: id, Text: prompt}
	c.index[id] = len(c.items)
	c.items = append(c.items, item)
	c.working = true
	c.lastPrompt = prompt
	c.canRetry = false
	c.err = ""
	c.activity = "thinking"
	c.thinkID = ""
	m.sideRoute[sessionID] = true
	m.markDirty(c.sessionID, item)
	if !m.isProviderBackedLocked(sessionID) {
		m.ensureThinkingLocked(c)
	}
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, framed, Delivery{}); err != nil {
		m.mu.Lock()
		delete(m.sideRoute, sessionID)
		m.mu.Unlock()
		m.failTurn(sideKey(sessionID), id, err.Error())
		return err
	}
	return nil
}

// ProposeSideChange creates an ask-before-change form on the main timeline.
func (m *Manager) ProposeSideChange(sessionID, summary, prompt string) (Item, error) {
	summary = strings.TrimSpace(summary)
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return Item{}, errf("Need a session and a change proposal.")
	}
	if summary == "" {
		summary = firstLine(prompt)
	}
	id := "form-" + shortID()
	it := Item{
		Kind:    "form",
		ID:      id,
		Name:    "Apply change?",
		Text:    "Side chat wants to send this to the main session. Confirm before anything runs.",
		Summary: summary,
		Status:  "pending",
		Code:    prompt,
		Fields: []FormField{
			{ID: "prompt", Label: "Prompt", Value: prompt, Required: true},
		},
		Actions: []RecoveryAction{
			{ID: "approve", Label: "Apply"},
			{ID: "deny", Label: "Keep as lookup"},
		},
	}
	// Always land on the main timeline, even if a side lookup turn is open.
	m.mu.Lock()
	c := m.get(sessionID)
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return it, nil
}

// RespondForm resolves an ask-before-change form. Approving delivers the prompt on main.
func (m *Manager) RespondForm(sessionID, itemID string, approved bool) error {
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "form" {
		m.mu.Unlock()
		return errf("No form to answer.")
	}
	prompt := strings.TrimSpace(it.Code)
	if prompt == "" {
		prompt = strings.TrimSpace(it.Summary)
	}
	if approved {
		it.Status = "approved"
	} else {
		it.Status = "denied"
	}
	it.Streaming = false
	c.items[c.index[itemID]] = it
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	if !approved {
		return nil
	}
	if prompt == "" {
		return errf("Nothing to apply.")
	}
	return m.Send(sessionID, prompt)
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

// IsBusy reports whether a main chat timeline is mid-turn or waiting on a pending approval.
func (m *Manager) IsBusy(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	return ok && !c.side && (c.working || len(c.approvals) > 0)
}

// BusySessionIDs returns all main-timeline session IDs currently working or awaiting approval.
func (m *Manager) BusySessionIDs() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []string
	for id, c := range m.chats {
		if c == nil || c.side {
			continue
		}
		if c.working || len(c.approvals) > 0 {
			out = append(out, id)
		}
	}
	return out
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
	was := c.working
	c.working = false
	c.canRetry = c.lastPrompt != ""
	c.activity = ""
	m.finishThinkingLocked(c)
	if c.side {
		c.err = msg
		errItem := Item{Kind: "error", ID: "err-" + userID, Text: msg}
		c.index[errItem.ID] = len(c.items)
		c.items = append(c.items, errItem)
		m.markDirty(sessionID, errItem)
	} else {
		// One card says what failed and offers retry; no banner or extra row.
		c.err = ""
	}
	m.upsertRecoveryLocked(c, "Couldn't send", msg)
	turn, fire := m.turnChangeLocked(c, was)
	emitID := sessionID
	isSide := c.side
	if isSide {
		emitID = strings.TrimSuffix(sessionID, "\x00side")
		if emitID == sessionID {
			emitID = strings.Split(sessionID, "\x00")[0]
		}
	}
	m.mu.Unlock()
	falseWorking := false
	if isSide {
		m.emitEvent(Event{Type: "side-working", SessionID: emitID, Working: &falseWorking})
		m.emitEvent(Event{Type: "side-error", SessionID: emitID, Error: msg})
	} else {
		m.emitEvent(Event{Type: "working", SessionID: emitID, Working: &falseWorking})
	}
	m.scheduleFlush()
	m.fireTurn(turn, fire)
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
		Name:   "Tasks",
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

func (m *Manager) upsertRecoveryLocked(c *chat, title, detail string) {
	id := "recover-" + shortID()
	it := Item{
		Kind:    "recovery",
		ID:      id,
		Name:    title,
		Text:    detail,
		Status:  "pending",
		Actions: DefaultRecoveryActions(),
	}
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
}

func (m *Manager) upsertNextStepLocked(c *chat, summary string) {
	step := strings.TrimSpace(summary)
	if step == "" {
		// Prefer the first incomplete plan step when the hook did not send a wrap-up line.
		if c.planID != "" {
			if i, ok := c.index[c.planID]; ok {
				for _, s := range c.items[i].Steps {
					st := strings.ToLower(s.Status)
					if st != "completed" && st != "done" && st != "cancelled" && st != "canceled" {
						step = s.Content
						break
					}
				}
			}
		}
	}
	if step == "" {
		return
	}
	c.nextStep = step
	id := "next-" + shortID()
	it := Item{Kind: "nextstep", ID: id, Name: "Next", Text: step, Status: "pending"}
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
}

// DefaultRecoveryActions is the calm recovery button set.
func DefaultRecoveryActions() []RecoveryAction {
	return []RecoveryAction{
		{ID: "retry", Label: "Retry"},
		{ID: "continue", Label: "Continue"},
		{ID: "rewind", Label: "Rewind"},
		{ID: "dismiss", Label: "Dismiss"},
	}
}

func firstLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = strings.TrimSpace(s[:i])
	}
	if len(s) > 120 {
		return s[:117] + "…"
	}
	return s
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
	// Called with and without m.mu held, so the timer has its own lock.
	m.flushMu.Lock()
	defer m.flushMu.Unlock()
	if m.flushing != nil {
		return
	}
	m.flushing = time.AfterFunc(flushInterval, m.flush)
}

func (m *Manager) flush() {
	m.flushMu.Lock()
	m.flushing = nil
	m.flushMu.Unlock()
	m.mu.Lock()
	batch := m.dirty
	m.dirty = make(map[string]map[string]Item)
	m.mu.Unlock()
	for sid, bag := range batch {
		emitType := "item"
		emitSID := sid
		if strings.Contains(sid, "\x00side") {
			emitType = "side-item"
			emitSID = strings.SplitN(sid, "\x00", 2)[0]
		}
		for _, item := range bag {
			it := item
			m.emitEvent(Event{Type: emitType, SessionID: emitSID, Item: &it})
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

func isPlanTool(name string) bool {
	s := strings.ToLower(strings.TrimSpace(name))
	s = strings.ReplaceAll(s, "_", "")
	s = strings.ReplaceAll(s, "-", "")
	s = strings.ReplaceAll(s, " ", "")
	switch s {
	case "todowrite", "updatetodos", "writetodos", "updatesteps", "updateplan":
		return true
	}
	return false
}

func planStatus(steps []PlanStep) string {
	if len(steps) == 0 {
		return "pending"
	}
	settled := 0
	active := false
	for _, s := range steps {
		switch strings.ToLower(strings.TrimSpace(s.Status)) {
		case "completed", "done", "skipped", "cancelled", "canceled", "failed", "error":
			settled++
		case "in_progress", "in-progress", "running", "active":
			active = true
		}
	}
	if settled == len(steps) {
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
