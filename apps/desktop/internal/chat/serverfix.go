package chat

import "strings"

// ServersNoticePrefix starts the id of a notice naming tool servers that
// didn't connect, so it can be found again to update or drop.
const ServersNoticePrefix = "servers:"

// SetServerCallObserver is told, once per call, about each tool server call
// that failed on a main timeline, so the app can find out why and attach
// fixes with SetToolFixes. Called on its own goroutine.
func (m *Manager) SetServerCallObserver(fn func(sessionID string, item Item)) {
	m.mu.Lock()
	m.onServerCallFailed = fn
	m.mu.Unlock()
}

// serverCallFixesLocked puts fixes already found back on a failed tool
// server call the agent re-reported, and says whether the call is new and
// worth a look.
func (m *Manager) serverCallFixesLocked(c *chat, item Item) (Item, bool) {
	if c.side || item.Kind != "tool" || item.Status != "error" || !strings.HasPrefix(item.Name, "mcp__") {
		return item, false
	}
	fixes, seen := c.toolFixes[item.ID]
	if seen {
		if len(fixes) > 0 && len(item.Fixes) == 0 {
			item.Fixes = fixes
		}
		return item, false
	}
	if c.toolFixes == nil {
		c.toolFixes = map[string][]Fix{}
	}
	c.toolFixes[item.ID] = nil
	return item, true
}

// SetToolFixes attaches fixes to a failed tool call, and keeps them there
// when the agent reports the call again.
func (m *Manager) SetToolFixes(sessionID, itemID string, fixes []Fix) {
	if sessionID == "" || itemID == "" || len(fixes) == 0 {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return
	}
	if c.toolFixes == nil {
		c.toolFixes = map[string][]Fix{}
	}
	c.toolFixes[itemID] = fixes
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "tool" {
		return
	}
	it.Fixes = fixes
	c.items[c.index[itemID]] = it
	m.markDirty(c.sessionID, it)
	m.scheduleFlush()
}

// ItemIDsWithPrefix lists the ids on the main timeline that start with prefix.
func (m *Manager) ItemIDsWithPrefix(sessionID, prefix string) []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return nil
	}
	var out []string
	for _, it := range c.items {
		if strings.HasPrefix(it.ID, prefix) {
			out = append(out, it.ID)
		}
	}
	return out
}
