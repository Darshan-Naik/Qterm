package chat

import "errors"

// How a session's chat stands, for whoever has something for its agent that
// the user didn't type: whether it is free, held by the user, or about to
// carry on by itself.

// ErrBusy is a send that only wanted a free agent and found it busy.
var ErrBusy = errors.New("the agent is busy")

// HasQueued reports whether messages are waiting to go to the agent.
func (m *Manager) HasQueued(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	return ok && len(c.queue) > 0
}

// IsHeld reports whether the user stopped the agent and hasn't said anything
// since.
func (m *Manager) IsHeld(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	return ok && c.queueHeld
}

// WillContinue reports whether it carries on without anyone asking: messages
// in its queue, or a turn waiting for a usage limit to reset.
func (m *Manager) WillContinue(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	return ok && (len(c.queue) > 0 || c.autoContinue != nil)
}

// SendIfFree sends the agent a message when nothing else has it: ErrBusy, and
// nothing sent, when it is mid-turn or will carry on by itself.
func (m *Manager) SendIfFree(sessionID, prompt string) error {
	return m.SendWith(sessionID, prompt, Delivery{ifFree: true})
}

// Nudge is word from the app to an agent mid-turn. It isn't a message in the
// conversation, so it isn't shown, queued or handed back; it is dropped when no
// turn can take it.
func (m *Manager) Nudge(sessionID, text string) {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	can := ok && c.canSteerLocked() && m.deliver != nil
	m.mu.Unlock()
	if can {
		_ = m.deliver(sessionID, text, Delivery{Now: true})
	}
}
