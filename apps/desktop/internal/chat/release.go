package chat

// ReleaseLive drops everything still live in a session's chat when its agent
// is ended for good (a released team member): pending approvals, queued
// messages and background tasks. The timeline stays. Callers clear the
// working mark after, with SetWorking, so nothing queued goes out.
func (m *Manager) ReleaseLive(sessionID string) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok {
		m.mu.Unlock()
		return
	}
	c.approvals = nil
	c.queue = nil
	c.queueHeld = false
	c.bgTasks = nil
	c.suggestion = ""
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}
