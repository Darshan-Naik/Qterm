package chat

// Activity is what the engine knows first-hand about a session's agent, for
// internal/activity to answer from.
type Activity struct {
	Working   bool
	Approvals int
	// Agents and Commands are the background work the agent lists as running;
	// Commands holds everything that isn't a sub-agent.
	Agents, Commands int
	// Queued: it will carry on without anyone asking (messages waiting, or a
	// turn waiting for a usage limit to reset).
	Queued bool
	// Tool is the newest tool call still running.
	Tool string
}

// toolLookback bounds the search for a running tool: a call still running sits
// near the end of the timeline.
const toolLookback = 40

// Activity reports a session's main timeline; ok is false when it has none.
func (m *Manager) Activity(sessionID string) (a Activity, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.chats[sessionID]
	if c == nil || c.side {
		return Activity{}, false
	}
	a = Activity{
		Working:   c.working,
		Approvals: len(c.approvals),
		Queued:    len(c.queue) > 0 || c.draining || c.autoContinue != nil,
	}
	for _, t := range c.bgTasks {
		if t.Kind == "agent" {
			a.Agents++
		} else {
			a.Commands++
		}
	}
	if c.working {
		a.Tool = runningToolLocked(c)
	}
	return a, true
}

func runningToolLocked(c *chat) string {
	for i := len(c.items) - 1; i >= max(0, len(c.items)-toolLookback); i-- {
		switch it := c.items[i]; {
		case it.Kind == "user" && !it.Steered:
			return ""
		case it.Kind == "tool" && it.Status == "running":
			return it.Name
		}
	}
	return ""
}

// AgentGone settles a session whose agent the app ended: nothing it had under
// way goes on. The queue is left alone, for the agent that takes over.
func (m *Manager) AgentGone(sessionID string) {
	m.mu.Lock()
	c := m.chats[sessionID]
	if c == nil || c.side || (!c.working && len(c.bgTasks) == 0) {
		m.mu.Unlock()
		return
	}
	was := c.working
	c.working = false
	c.bgTasks = nil
	c.activity = ""
	m.endTurnLocked(c)
	m.finishThinkingLocked(c)
	c.thinkID = ""
	m.finishRunningToolsLocked(c)
	turn, fire := m.turnChangeLocked(c, was)
	turn.Gone = true
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	m.scheduleFlush()
	m.fireTurn(turn, fire)
}

// NoteStopping records that the turn under way was asked to stop, so its end
// isn't taken for a finished one.
func (m *Manager) NoteStopping(sessionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if c := m.chats[sessionID]; c != nil && c.working {
		c.stopping = true
	}
}
