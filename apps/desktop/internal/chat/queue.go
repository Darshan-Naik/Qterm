package chat

import (
	"errors"
	"slices"
	"strings"
)

// Messages the user sends while the agent is busy wait here, in order, and
// go out as turns end. The queue is part of the state snapshot so a panel
// that remounts still shows it.

type queuedPrompt struct {
	id     string
	text   string
	images []Image
	// The messages it was grouped from, in order. Nil for one on its own.
	parts []queuedPrompt
}

func (c *chat) queuedView() []QueuedMessage {
	if len(c.queue) == 0 {
		return nil
	}
	out := make([]QueuedMessage, len(c.queue))
	for i, q := range c.queue {
		out[i] = QueuedMessage{ID: q.id, Text: q.text, ImageCount: len(q.images)}
		for _, part := range q.parts {
			out[i].Parts = append(out[i].Parts, part.text)
		}
	}
	return out
}

// busyLocked reports whether a new message has to wait its turn.
func (c *chat) busyLocked() bool {
	return c.working || c.draining || c.handingOver || len(c.approvals) > 0 || len(c.queue) > 0
}

// SubmitUser is a message the user sent: it goes straight out when the agent
// is free, and waits in the queue while it is busy. Reports whether it was
// queued.
func (m *Manager) SubmitUser(sessionID, prompt string, images []Image) (bool, error) {
	return m.SubmitUserSteer(sessionID, prompt, images, false)
}

// SubmitUserSteer is SubmitUser where steer has a message sent while the
// agent works join the turn under way, when the agent can take it that way.
func (m *Manager) SubmitUserSteer(sessionID, prompt string, images []Image, steer bool) (bool, error) {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return false, errf("Need a session and a prompt.")
	}
	m.mu.Lock()
	c := m.get(sessionID)
	// Sending is the user taking the conversation up again.
	c.queueHeld, c.outOfPlan = false, false
	m.cancelWaitLocked(c)
	c.suggestion = ""
	if steer && c.canSteerLocked() {
		m.mu.Unlock()
		return false, m.SendWith(sessionID, prompt, Delivery{Images: images, Now: true})
	}
	if !c.busyLocked() {
		m.mu.Unlock()
		err := m.SendWith(sessionID, prompt, Delivery{Images: images})
		if !errors.Is(err, ErrBusy) {
			return false, err
		}
		// Another message got in first and is handing the chat over: this one goes
		// after it.
		m.mu.Lock()
	}
	c.queue = append(c.queue, queuedPrompt{id: shortID(), text: prompt, images: images})
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	m.drainQueue(sessionID)
	return true, nil
}

// SubmitApp is a message the app or another agent sends. To a session waiting
// for its usage limit it would only fail, so there it goes once the limit has
// reset; otherwise it is as if the user had sent it.
func (m *Manager) SubmitApp(sessionID, prompt string, steer bool) (bool, error) {
	prompt = strings.TrimSpace(prompt)
	m.mu.Lock()
	c := m.get(sessionID)
	if prompt == "" || !c.waitsForLimitLocked() {
		m.mu.Unlock()
		return m.SubmitUserSteer(sessionID, prompt, nil, steer)
	}
	c.queue = append(c.queue, queuedPrompt{id: shortID(), text: prompt})
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return true, nil
}

// TakeQueue takes everything waiting to go to the agent off the queue.
func (m *Manager) TakeQueue(sessionID string) []string {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok || len(c.queue) == 0 {
		m.mu.Unlock()
		return nil
	}
	texts := make([]string, len(c.queue))
	for i, q := range c.queue {
		texts[i] = q.text
	}
	c.queue = nil
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return texts
}

// HoldQueue keeps queued messages waiting: the user stopped the turn, so
// nothing more goes until they send again or send one by hand.
func (m *Manager) HoldQueue(sessionID string) {
	m.mu.Lock()
	m.get(sessionID).queueHeld = true
	m.mu.Unlock()
}

// SendQueuedNow hands one queued message to the agent right away, within the
// turn it is on. False when it already went.
func (m *Manager) SendQueuedNow(sessionID, id string) (bool, error) {
	m.mu.Lock()
	c := m.get(sessionID)
	// For the agent that takes over, which can't before this one is done.
	if c.next != nil && (c.working || len(c.approvals) > 0) {
		m.mu.Unlock()
		return true, nil
	}
	q, ok := c.takeQueuedLocked(id)
	if !ok {
		m.mu.Unlock()
		return false, nil
	}
	c.queueHeld, c.outOfPlan = false, false
	m.cancelWaitLocked(c)
	now := c.working
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return true, m.SendWith(sessionID, q.text, Delivery{Images: q.images, Now: now})
}

// RemoveQueued drops a queued message unsent.
func (m *Manager) RemoveQueued(sessionID, id string) {
	m.mu.Lock()
	c := m.get(sessionID)
	if _, ok := c.takeQueuedLocked(id); !ok {
		m.mu.Unlock()
		return
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// TakeQueued hands a queued message back to be edited. It leaves the queue
// rather than changing in place, so a turn ending mid-edit can't send the
// old wording.
func (m *Manager) TakeQueued(sessionID, id string) (TakenMessage, bool) {
	m.mu.Lock()
	c := m.get(sessionID)
	q, ok := c.takeQueuedLocked(id)
	if !ok {
		m.mu.Unlock()
		return TakenMessage{}, false
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return TakenMessage{Text: q.text, Images: nonNilImages(q.images)}, true
}

func (c *chat) takeQueuedLocked(id string) (queuedPrompt, bool) {
	for i, q := range c.queue {
		if q.id == id {
			c.queue = append(c.queue[:i:i], c.queue[i+1:]...)
			return q, true
		}
	}
	return queuedPrompt{}, false
}

// drainQueue sends the oldest queued message when the agent is free.
func (m *Manager) drainQueue(sessionID string) {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok || c.side || c.queueHeld || c.outOfPlan || c.working || c.draining || c.handingOver || len(c.approvals) > 0 || len(c.queue) == 0 {
		m.mu.Unlock()
		return
	}
	next := c.queue[0]
	c.queue = c.queue[1:]
	c.draining = true
	m.mu.Unlock()
	// Not inline: this runs from the agent's own callbacks, which may hold
	// its locks while they report the turn ending.
	go func() {
		err := m.SendWith(sessionID, next.text, Delivery{Images: next.images})
		m.mu.Lock()
		c.draining = false
		if errors.Is(err, ErrBusy) {
			c.queue, err = slices.Insert(c.queue, 0, next), nil
		}
		// A send that failed shows as a recovery card; the rest wait for
		// the user rather than failing one after another.
		if err != nil {
			c.queueHeld = true
		}
		st := m.metaLocked(c)
		m.mu.Unlock()
		m.emitMeta(sessionID, st)
		m.drainQueue(sessionID)
	}()
}

// UnansweredUserID is the last user message when the agent has done nothing
// visible with it yet (only thinking), else "".
func (m *Manager) UnansweredUserID(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok {
		return ""
	}
	return unansweredUserLocked(c, false)
}

func unansweredUserLocked(c *chat, afterStop bool) string {
	for i := len(c.items) - 1; i >= 0; i-- {
		it := c.items[i]
		switch {
		case it.Kind == "user":
			return it.ID
		case it.Kind == "thinking" && isPlaceholderThought(it.Text):
		case afterStop && it.Kind == "recovery":
		default:
			return ""
		}
	}
	return ""
}

// isPlaceholderThought is the app's own "Thinking…" card, not anything the
// agent said.
func isPlaceholderThought(text string) bool {
	switch strings.TrimSpace(text) {
	case "", "Thinking…", "Thought":
		return true
	}
	return false
}

// Retract takes the user's last message back off the timeline after a stop,
// when the agent hadn't got anywhere with it. False when it had.
func (m *Manager) Retract(sessionID, userID string) (TakenMessage, bool) {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok || userID == "" || unansweredUserLocked(c, true) != userID {
		m.mu.Unlock()
		return TakenMessage{}, false
	}
	at := c.index[userID]
	user := c.items[at]
	c.items = c.items[:at]
	c.index = make(map[string]int, len(c.items))
	for i, it := range c.items {
		c.index[it.ID] = i
	}
	images := c.lastImages
	if user.Text != c.lastPrompt {
		images = nil
	}
	c.thinkID = ""
	c.lastPrompt = ""
	c.lastImages = nil
	c.canRetry = false
	delete(m.dirty, sessionID)
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return TakenMessage{Text: user.Text, Images: nonNilImages(images)}, true
}

func nonNilImages(images []Image) []Image {
	if images == nil {
		return []Image{}
	}
	return images
}
