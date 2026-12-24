package chat

import (
	"strings"
	"time"
)

// SwitchAgent marks the session's move to another agent: the timeline so far
// stays, with a notice where the new agent takes over. Whatever the old agent
// was doing has ended; its model, effort, meter and pending approvals go
// with it.
func (m *Manager) SwitchAgent(sessionID, model, notice string) State {
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	c.working = false
	c.activity = ""
	c.err = ""
	c.canRetry = false
	c.lastPrompt = ""
	c.lastImages = nil
	c.suggestion = ""
	c.nextStep = ""
	c.contextUsed, c.contextMax = 0, 0
	c.bgTasks = nil
	c.approvals = nil
	c.model = strings.TrimSpace(model)
	c.effort = ""
	c.turnStart = time.Time{}
	m.finishThinkingLocked(c)
	m.finishRunningToolsLocked(c)
	c.thinkID, c.toolID, c.permID, c.planID = "", "", "", ""
	if notice = strings.TrimSpace(notice); notice != "" {
		it := Item{Kind: "notice", ID: "switch-" + shortID(), Text: notice}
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
	m.drainQueue(sessionID)
	return st
}
