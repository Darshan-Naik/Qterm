package chat

import (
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
	sessionID string
	items     []Item
	index     map[string]int
	working   bool
	mode      string
	model     string
	suggestion string
	err       string
	turnStart time.Time
}

// NewManager builds a chat manager.
func NewManager(emit Emitter, deliver DeliverPrompt) *Manager {
	return &Manager{
		chats:   make(map[string]*chat),
		emit:    emit,
		deliver: deliver,
		dirty:   make(map[string]map[string]Item),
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

// Snapshot returns current state (empty items if never used).
func (m *Manager) Snapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	items := make([]Item, len(c.items))
	copy(items, c.items)
	return State{
		SessionID:      sessionID,
		Items:          items,
		Working:        c.working,
		PermissionMode: c.mode,
		Model:          c.model,
		Suggestion:     c.suggestion,
		Error:          c.err,
	}
}

// Send appends a user message and delivers the prompt to the agent.
func (m *Manager) Send(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	m.mu.Lock()
	c := m.get(sessionID)
	id := uuid.NewString()
	if len(id) > 12 {
		id = id[:12]
	}
	item := Item{Kind: "user", ID: id, Text: prompt}
	c.index[id] = len(c.items)
	c.items = append(c.items, item)
	c.working = true
	c.turnStart = time.Now()
	c.err = ""
	m.markDirty(sessionID, item)
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, prompt); err != nil {
		m.mu.Lock()
		c = m.get(sessionID)
		c.working = false
		c.err = err.Error()
		errItem := Item{Kind: "error", ID: "err-" + id, Text: err.Error()}
		c.index[errItem.ID] = len(c.items)
		c.items = append(c.items, errItem)
		m.markDirty(sessionID, errItem)
		m.mu.Unlock()
		falseWorking := false
		m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &falseWorking})
		m.scheduleFlush()
		return err
	}
	return nil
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

// SetWorking updates the turn flag.
func (m *Manager) SetWorking(sessionID string, working bool) {
	m.mu.Lock()
	c := m.get(sessionID)
	c.working = working
	if !working && !c.turnStart.IsZero() {
		// Stamp duration on the last user message of this turn.
		for i := len(c.items) - 1; i >= 0; i-- {
			if c.items[i].Kind == "user" {
				c.items[i].DurationMs = time.Since(c.turnStart).Milliseconds()
				m.markDirty(sessionID, c.items[i])
				break
			}
		}
		c.turnStart = time.Time{}
	}
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Working: &working})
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
		c.items[i] = it
		m.markDirty(sessionID, it)
	} else {
		it := Item{Kind: "assistant", ID: itemID, Text: text}
		c.index[itemID] = len(c.items)
		c.items = append(c.items, it)
		m.markDirty(sessionID, it)
	}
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

type chatError string

func (e chatError) Error() string { return string(e) }

func errf(msg string) error { return chatError(msg) }
