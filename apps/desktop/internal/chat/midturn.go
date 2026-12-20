package chat

// MidTurnChanges says which composer settings a live agent applies to the
// turn under way. One it can't apply takes effect from the next turn.
// Moving the session to another agent is never allowed mid-turn.
type MidTurnChanges struct {
	PermissionMode bool `json:"permissionMode"`
	Model          bool `json:"model"`
	Effort         bool `json:"effort"`
}

// SetMidTurnChanges records what the session's running agent applies
// mid-turn; nil when no agent is running.
func (m *Manager) SetMidTurnChanges(sessionID string, changes *MidTurnChanges) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok && changes == nil {
		m.mu.Unlock()
		return
	}
	if !ok {
		c = m.get(sessionID)
	}
	if sameMidTurn(c.midTurn, changes) {
		m.mu.Unlock()
		return
	}
	if changes != nil {
		v := *changes
		c.midTurn = &v
	} else {
		c.midTurn = nil
	}
	st := c.snapshot()
	m.mu.Unlock()
	m.emitState(sessionID, st)
}

// midTurnView is a copy for a snapshot, so a later change can't reach it.
func (c *chat) midTurnView() *MidTurnChanges {
	if c.midTurn == nil {
		return nil
	}
	v := *c.midTurn
	return &v
}

func sameMidTurn(a, b *MidTurnChanges) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}
