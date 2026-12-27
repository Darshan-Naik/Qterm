package chat

import (
	"slices"
	"strings"
	"time"
)

// AgentSwitch is a session's move to another agent.
type AgentSwitch struct {
	To Handoff
	// Model is the id the new agent starts on ("" for its default).
	Model string
	// Effort is the level wanted ("" for its default), and Levels what its model
	// has, nil when unknown: it starts at the nearest of them.
	Effort string
	Levels []string
	// Boosts stay on only where the agent is the same one.
	Boosts Boosts
	// HandsOver: the conversation so far goes to the new agent, so a divider
	// marks where it took over.
	HandsOver bool
	// Mode is how much it may do; "" keeps the chat's.
	Mode string
	// KeepNext: only moved elsewhere, it still goes to whoever was picked next.
	KeepNext bool
	// Sending: a message is on its way out behind this, so the queue waits.
	Sending bool
}

// SwitchAgent moves the session's timeline to another agent: what was said
// stays, above a divider. Whatever the old agent was doing has ended; its
// model, effort, meter and pending approvals go with it. Moving twice before
// anything is sent leaves one divider, not a stack of them.
func (m *Manager) SwitchAgent(sessionID string, sw AgentSwitch) State {
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	c.working = false
	c.activity = ""
	c.err = ""
	c.canRetry = false
	c.lastPrompt = ""
	c.lastImages = nil
	c.failure, c.failedLast, c.outOfPlan, c.resumed = nil, false, false, false
	c.suggestion = ""
	c.nextStep = ""
	c.contextUsed, c.contextMax = 0, 0
	c.bgTasks = nil
	c.approvals = nil
	c.canUndoRewind = false
	c.model = strings.TrimSpace(sw.Model)
	c.modelChosen = c.model != ""
	c.carryEffortLocked(strings.TrimSpace(sw.Effort), sw.Levels)
	c.boosts = sw.Boosts
	if sw.Mode != "" {
		c.mode, c.heldMode = NormalizePermissionMode(sw.Mode), ""
	}
	if !sw.KeepNext {
		c.next = nil
	}
	c.turnStart = time.Time{}
	m.cancelWaitLocked(c)
	m.finishThinkingLocked(c)
	m.finishRunningToolsLocked(c)
	c.steering = nil
	c.thinkID, c.toolID, c.permID, c.planID = "", "", "", ""
	for i, it := range c.items {
		c.items[i] = asEarlier(it)
	}
	if n := len(c.items); n > 0 && c.items[n-1].Handoff != nil {
		delete(c.index, c.items[n-1].ID)
		c.items = slices.Clip(c.items[:n-1])
	}
	if sw.HandsOver {
		it := HandoffNotice("handoff:"+shortID(), sw.To)
		c.index[it.ID] = len(c.items)
		c.items = append(c.items, it)
	}
	turn, fire := m.turnChangeLocked(c, was)
	st := m.snapshotLocked(c)
	delete(m.dirty, sessionID)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	m.fireTurn(turn, fire)
	// What the user queued goes to the new agent.
	if !sw.Sending {
		m.drainQueue(sessionID)
	}
	return st
}
