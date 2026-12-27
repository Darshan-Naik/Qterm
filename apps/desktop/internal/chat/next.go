package chat

// NextAgent is another agent the user picked for a chat: it takes over with the
// next message. Until then the chat is still the current agent's, running and
// all, so picking that one again is as if nothing happened. The composer sets
// this one up meanwhile.
type NextAgent struct {
	AdapterID string
	// Chosen is what it was set up with, and Now that held to what it and its
	// model can do.
	Chosen Choices
	Now    Choices
	// EffortSet: the user picked its effort, rather than it being carried over.
	EffortSet bool
	// Brief is the hand-off to give it, where the user wrote it themselves.
	Brief string
}

// SetNextAgents wires the agents picked to take over: load is asked for a chat's
// when it is first opened, and handOver moves a chat to one as a message goes out.
func (m *Manager) SetNextAgents(load func(sessionID string) *NextAgent, handOver func(sessionID string, next NextAgent)) {
	m.mu.Lock()
	m.loadNext, m.handOver = load, handOver
	m.mu.Unlock()
}

// Next is the agent picked to take a chat over, nil when it stays with its own.
func (m *Manager) Next(sessionID string) *NextAgent {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	if c.next == nil {
		return nil
	}
	next := *c.next
	return &next
}

// SetNext picks the agent to take a chat over; nil has it stay with its own.
func (m *Manager) SetNext(sessionID string, next *NextAgent) State {
	m.mu.Lock()
	c := m.get(sessionID)
	c.next = next
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return st
}

// HasUserMessage reports whether anything was said in a chat yet.
func (m *Manager) HasUserMessage(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, it := range m.get(sessionID).items {
		if it.Kind == "user" {
			return true
		}
	}
	return false
}

// handOverLocked moves the chat to the agent picked for it, ahead of the message
// that is for that one. The lock is let go of meanwhile: what comes in then
// waits in the queue.
func (m *Manager) handOverLocked(c *chat) {
	next := *c.next
	c.next, c.handingOver = nil, true
	m.mu.Unlock()
	if m.handOver != nil {
		m.handOver(c.sessionID, next)
	}
	m.mu.Lock()
	c.handingOver = false
}
