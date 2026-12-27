package chat

import "qterm/internal/chatimage"

// Steering: a message the user sends while the agent works can join the turn
// under way (the agent reads it after the step it is on) instead of waiting
// for the turn to end. It shows as pending until the agent's next step takes
// it in. A stop hands back the ones the agent never read; they go to the
// front of the queue.

type steeredPrompt struct {
	uuid   string
	itemID string
	text   string
	images []Image
}

// SetSteers records whether the session's running agent can take a message
// into the turn under way, and which settings it can change in it (nil when
// no agent is running).
func (m *Manager) SetSteers(sessionID string, steers bool, midTurn *MidTurnChanges) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok && !steers && midTurn == nil {
		m.mu.Unlock()
		return
	}
	if !ok {
		c = m.get(sessionID)
	}
	c.steers = steers
	c.midTurn = midTurn
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// canSteerLocked: a message can join the turn under way without stopping
// it. Not while a question is open: that is for the user to answer first.
func (c *chat) canSteerLocked() bool {
	// Nor when the message is for the agent that takes over.
	return c.next == nil && c.working && !c.side && c.steers && len(c.approvals) == 0
}

// settleSteeredLocked takes the pending mark off steered messages: the agent
// has had them. forget also lets them go, the turn they joined being over.
func (m *Manager) settleSteeredLocked(c *chat, forget bool) {
	for _, s := range c.steering {
		at, ok := c.index[s.itemID]
		if !ok || at >= len(c.items) {
			continue
		}
		it := c.items[at]
		if it.Kind != "user" || !it.Pending {
			continue
		}
		it.Pending = false
		c.items[at] = it
		m.markDirty(c.sessionID, it)
	}
	if forget {
		c.steering = nil
	}
}

// stepEndedLocked is told about each item the agent reports: a tool call
// that finished is a step ending, which is when steered messages go in.
func (m *Manager) stepEndedLocked(c *chat, item Item) {
	if len(c.steering) == 0 || item.Kind != "tool" || item.Status == "running" || item.Status == "pending" {
		return
	}
	m.settleSteeredLocked(c, false)
}

// RequeueUnread takes steered messages the agent dropped unread (on a stop)
// off the timeline and puts them back at the front of the queue, in the
// order they were sent. Returns the queue ids they got, by timeline item id.
func (m *Manager) RequeueUnread(sessionID string, uuids []string) map[string]string {
	if sessionID == "" || len(uuids) == 0 {
		return nil
	}
	dropped := make(map[string]bool, len(uuids))
	for _, u := range uuids {
		dropped[u] = true
	}
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok {
		m.mu.Unlock()
		return nil
	}
	back := map[string]string{}
	var front []queuedPrompt
	kept := c.steering[:0]
	for _, s := range c.steering {
		if !dropped[s.uuid] {
			kept = append(kept, s)
			continue
		}
		if m.removeItemLocked(c, s.itemID) {
			q := queuedPrompt{id: shortID(), text: s.text, images: s.images}
			front = append(front, q)
			back[s.itemID] = q.id
		}
	}
	c.steering = kept
	if len(front) == 0 {
		m.mu.Unlock()
		return nil
	}
	c.queue = append(front, c.queue...)
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return back
}

// LastItemID is the id of the last item on the main timeline.
func (m *Manager) LastItemID(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok || len(c.items) == 0 {
		return ""
	}
	return c.items[len(c.items)-1].ID
}

func (m *Manager) removeItemLocked(c *chat, itemID string) bool {
	at, ok := c.index[itemID]
	if !ok || at >= len(c.items) {
		return false
	}
	c.items = append(c.items[:at:at], c.items[at+1:]...)
	c.index = make(map[string]int, len(c.items))
	for i, it := range c.items {
		c.index[it.ID] = i
	}
	delete(m.dirty[c.sessionID], itemID)
	return true
}

// lastStarterLocked is the user message that started the turn: the last one
// not steered into it.
func lastStarterLocked(c *chat) int {
	for i := len(c.items) - 1; i >= 0; i-- {
		if c.items[i].Kind == "user" && !c.items[i].Steered {
			return i
		}
	}
	return -1
}

// withPreviews adds a thumbnail for each image that can have one, and its
// full-size copy, to a user item.
func withPreviews(it Item, images []Image) Item {
	for _, img := range images {
		p, ok := chatimage.Of(img.MediaType, img.Data)
		if !ok {
			continue
		}
		it.Thumbnails = append(it.Thumbnails, p.Thumb)
		it.Images = append(it.Images, p.Full)
	}
	return it
}
