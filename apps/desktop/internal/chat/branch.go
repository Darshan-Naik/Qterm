package chat

import (
	"strings"
	"time"
)

// Helpers for branching a conversation (rewind, fork) and driving a side chat
// on its own forked agent connection without disturbing the main timeline.

// UserMessage returns the agent's message id and text for a user item on the
// timeline that the current agent can go back to.
func (m *Manager) UserMessage(sessionID, itemID string) (uuid, text string, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, exists := m.chats[sessionID]
	if !exists {
		return "", "", false
	}
	it, found := m.itemByID(c, itemID)
	if !found || it.Kind != "user" || it.Earlier {
		return "", "", false
	}
	return it.UUID, it.Text, true
}

// IsUnsettled reports whether the session is mid-turn or waiting on an approval.
func (m *Manager) IsUnsettled(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return false
	}
	return c.working || len(c.approvals) > 0
}

// ResetTimeline replaces the session's whole timeline (including with an empty
// slice, such as rewinding to before the first message) and emits a fresh state.
// Permission mode, model and effort are preserved.
func (m *Manager) ResetTimeline(sessionID string, items []Item, canUndoRewind bool) State {
	items = withTurnCards(items)
	m.mu.Lock()
	c := m.get(sessionID)
	copied := make([]Item, 0, len(items))
	index := make(map[string]int, len(items))
	for _, it := range items {
		if it.ID == "" {
			continue
		}
		if _, dup := index[it.ID]; dup {
			continue
		}
		it.Streaming = false
		index[it.ID] = len(copied)
		copied = append(copied, it)
	}
	c.items = copied
	c.index = index
	c.working = false
	c.canRetry = false
	c.lastPrompt = ""
	c.err = ""
	c.activity = ""
	c.suggestion = ""
	c.nextStep = ""
	c.thinkID, c.toolID, c.permID, c.planID = "", "", "", ""
	c.turnStart = time.Time{}
	c.bgTasks = nil
	c.approvals = nil
	c.steering = nil
	c.canUndoRewind = canUndoRewind
	delete(m.dirty, sessionID)
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return st
}

// SetCanUndoRewind updates whether the session has a rewind that can still be undone.
func (m *Manager) SetCanUndoRewind(sessionID string, can bool) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if c.canUndoRewind == can {
		m.mu.Unlock()
		return
	}
	c.canUndoRewind = can
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// AppendSideUser records a user question on the session's side chat timeline
// and marks the side chat working. Used when the side chat runs on its own
// forked connection (separate from the main session).
func (m *Manager) AppendSideUser(sessionID, prompt string) (string, State) {
	prompt = strings.TrimSpace(prompt)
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
	c.turnStart = time.Now()
	m.markDirty(c.sessionID, item)
	st := m.snapshotLocked(c)
	st.SessionID = sessionID
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
	return id, st
}

// UpsertSideItem adds or updates an item directly on the session's side chat timeline.
func (m *Manager) UpsertSideItem(sessionID string, item Item) {
	if sessionID == "" || item.ID == "" {
		return
	}
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	if i, ok := c.index[item.ID]; ok {
		c.items[i] = item
	} else {
		c.index[item.ID] = len(c.items)
		c.items = append(c.items, item)
	}
	m.markDirty(c.sessionID, item)
	m.mu.Unlock()
	m.scheduleFlush()
}

// SetSideWorking updates the side chat's working flag and settles streaming cards on idle.
func (m *Manager) SetSideWorking(sessionID string, working bool) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	c.working = working
	if !working {
		c.activity = ""
		m.finishThinkingLocked(c)
		c.thinkID = ""
		m.finishRunningToolsLocked(c)
	} else {
		c.err = ""
	}
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()
}

// FailSideTurn marks a side chat turn failed with an error message.
func (m *Manager) FailSideTurn(sessionID, msg string) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	c.working = false
	c.activity = ""
	c.err = msg
	m.finishThinkingLocked(c)
	c.thinkID = ""
	m.finishRunningToolsLocked(c)
	m.mu.Unlock()
	working := false
	m.emitEvent(Event{Type: "side-working", SessionID: sessionID, Working: &working})
	m.emitEvent(Event{Type: "side-error", SessionID: sessionID, Error: msg})
	m.scheduleFlush()
}

// AddSideApproval records a pending approval on the side chat timeline.
func (m *Manager) AddSideApproval(sessionID string, a Approval) {
	if sessionID == "" || a.ID == "" {
		return
	}
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	replaced := false
	for i := range c.approvals {
		if c.approvals[i].ID == a.ID {
			c.approvals[i] = a
			replaced = true
			break
		}
	}
	if !replaced {
		c.approvals = append(c.approvals, a)
	}
	st := m.snapshotLocked(c)
	st.SessionID = sessionID
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-state", SessionID: sessionID, State: &st})
}

// RemoveSideApproval drops a pending approval from the side chat timeline.
func (m *Manager) RemoveSideApproval(sessionID, approvalID string) bool {
	m.mu.Lock()
	c, ok := m.chats[sideKey(sessionID)]
	if !ok {
		m.mu.Unlock()
		return false
	}
	idx := -1
	for i := range c.approvals {
		if c.approvals[i].ID == approvalID {
			idx = i
			break
		}
	}
	if idx < 0 {
		m.mu.Unlock()
		return false
	}
	c.approvals = append(c.approvals[:idx:idx], c.approvals[idx+1:]...)
	st := m.snapshotLocked(c)
	st.SessionID = sessionID
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-state", SessionID: sessionID, State: &st})
	return true
}

// ClearSide drops the session's side chat state and notifies the UI.
func (m *Manager) ClearSide(sessionID string) {
	if sessionID == "" {
		return
	}
	key := sideKey(sessionID)
	m.mu.Lock()
	delete(m.chats, key)
	delete(m.dirty, key)
	delete(m.sideRoute, sessionID)
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-cleared", SessionID: sessionID})
}
