package chat

// RemoveItem drops a timeline item (a notice that no longer applies).
// Reports whether it was there.
func (m *Manager) RemoveItem(sessionID, itemID string) bool {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok {
		m.mu.Unlock()
		return false
	}
	idx, ok := c.index[itemID]
	if !ok || idx < 0 || idx >= len(c.items) {
		m.mu.Unlock()
		return false
	}
	c.items = append(c.items[:idx:idx], c.items[idx+1:]...)
	c.index = make(map[string]int, len(c.items))
	for i, it := range c.items {
		c.index[it.ID] = i
	}
	delete(m.dirty[sessionID], itemID)
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return true
}
