package chat

// Pending approvals live on the timeline's state so a panel that mounts late
// (or remounts) still shows what the agent is waiting on.

// AddApproval records a pending approval (replacing one with the same id).
func (m *Manager) AddApproval(sessionID string, a Approval) {
	if sessionID == "" || a.ID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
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
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// RemoveApproval drops a pending approval. Reports whether it was there.
func (m *Manager) RemoveApproval(sessionID, approvalID string) bool {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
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
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return true
}

// Decline marks the call an approval was about as one the user said no to, so
// it doesn't read as having run or failed.
func (m *Manager) Decline(sessionID, itemID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok || itemID == "" {
		return
	}
	if c.declined == nil {
		c.declined = map[string]bool{}
	}
	c.declined[itemID] = true
	if i, shown := c.index[itemID]; shown && c.items[i].Kind == "tool" {
		c.items[i].Declined = true
		m.markDirty(c.sessionID, c.items[i])
		m.scheduleFlush()
	}
}

// Approvals returns the session's pending approvals.
func (m *Manager) Approvals(sessionID string) []Approval {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return nil
	}
	return append([]Approval(nil), c.approvals...)
}

// ItemCount is how many timeline items the session has (0 if none).
func (m *Manager) ItemCount(sessionID string) int {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return 0
	}
	return len(c.items)
}

// MergeHistory puts an earlier conversation ahead of the live timeline.
// Items already on the timeline (same id) are kept as they are.
func (m *Manager) MergeHistory(sessionID string, history []Item) State {
	m.mu.Lock()
	c := m.get(sessionID)
	if len(history) == 0 {
		st := m.snapshotLocked(c)
		m.mu.Unlock()
		return st
	}
	history = withTurnCards(history)
	merged := make([]Item, 0, len(history)+len(c.items))
	seen := make(map[string]struct{}, len(history))
	// A message shown live is in the record too, under its own item id; the
	// agent's id for it is what the two share.
	live := make(map[string]struct{})
	for _, it := range c.items {
		if it.Kind == "user" && it.UUID != "" {
			live[it.UUID] = struct{}{}
		}
	}
	for _, it := range history {
		if it.ID == "" {
			continue
		}
		if _, shown := c.index[it.ID]; shown {
			continue
		}
		if _, dup := seen[it.ID]; dup {
			continue
		}
		if _, shown := live[it.UUID]; shown && it.Kind == "user" && it.UUID != "" {
			continue
		}
		seen[it.ID] = struct{}{}
		it.Streaming = false
		merged = append(merged, it)
	}
	merged = append(merged, c.items...)
	c.items = merged
	c.index = make(map[string]int, len(merged))
	for i, it := range merged {
		c.index[it.ID] = i
	}
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return st
}

// ReplaceItems swaps the timeline for a freshly loaded conversation (after
// the agent ran in the terminal). Mode, model and approvals stay.
func (m *Manager) ReplaceItems(sessionID string, items []Item) State {
	m.mu.Lock()
	c := m.get(sessionID)
	c.items = nil
	c.index = make(map[string]int, len(items))
	c.steering = nil
	c.thinkID, c.toolID, c.permID, c.planID = "", "", "", ""
	delete(m.dirty, sessionID)
	m.mu.Unlock()
	return m.MergeHistory(sessionID, items)
}
