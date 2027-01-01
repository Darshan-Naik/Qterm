package chat

import (
	"slices"
	"strings"
	"time"
)

// NonEmptyRows drops the parts that take up nothing.
func NonEmptyRows(rows ...ContextRow) []ContextRow {
	out := []ContextRow{}
	for _, r := range rows {
		if r.Tokens > 0 {
			out = append(out, r)
		}
	}
	return out
}

// SetContext stores a calm context-window meter (not a dump of contents).
func (m *Manager) SetContext(sessionID string, used, max int) {
	if sessionID == "" || max <= 0 {
		return
	}
	if used < 0 {
		used = 0
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.contextUsed = used
	c.contextMax = max
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// SetSuggestion stores what the agent suggests the user say next ("" clears it).
func (m *Manager) SetSuggestion(sessionID, text string) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if c.suggestion == text {
		m.mu.Unlock()
		return
	}
	c.suggestion = text
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// SetBackgroundTasks replaces the work the agent has running between turns.
func (m *Manager) SetBackgroundTasks(sessionID string, tasks []BackgroundTask) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	c.bgTasks = datedTasks(c.bgTasks, tasks)
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// datedTasks is next, each task with the time it was first heard of.
func datedTasks(known, next []BackgroundTask) []BackgroundTask {
	out := slices.Clone(next)
	for i := range out {
		if at := slices.IndexFunc(known, func(t BackgroundTask) bool { return t.ID == out[i].ID }); at >= 0 {
			out[i].StartedAt = known[at].StartedAt
		} else if out[i].StartedAt == 0 {
			out[i].StartedAt = time.Now().UnixMilli()
		}
	}
	return out
}

// Rewind drops the last incomplete turn (last user prompt and everything after it).
func (m *Manager) Rewind(sessionID string) error {
	m.mu.Lock()
	c := m.get(sessionID)
	cut := -1
	for i := len(c.items) - 1; i >= 0; i-- {
		if c.items[i].Kind == "user" {
			cut = i
			break
		}
	}
	if cut < 0 {
		m.mu.Unlock()
		return errf("Nothing to rewind.")
	}
	removed := c.items[cut:]
	c.items = c.items[:cut]
	c.index = make(map[string]int, len(c.items))
	for i, it := range c.items {
		c.index[it.ID] = i
	}
	for _, it := range removed {
		delete(m.dirty[sessionID], it.ID)
	}
	c.working = false
	c.canRetry = false
	c.lastPrompt = ""
	c.err = ""
	c.activity = ""
	c.thinkID = ""
	c.toolID = ""
	c.permID = ""
	c.planID = ""
	c.turnStart = time.Time{}
	notice := Item{Kind: "notice", ID: "rewind-" + shortID(), Text: "Rewound to before the last message."}
	c.push(notice)
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	return nil
}

// ContinueAfterStop nudges the agent to resume without replaying the last prompt.
func (m *Manager) ContinueAfterStop(sessionID string) error {
	return m.Send(sessionID, "Continue from where you left off.")
}

// RespondRecovery handles a recovery card action.
func (m *Manager) RespondRecovery(sessionID, itemID, action string) error {
	action = strings.TrimSpace(strings.ToLower(action))
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "recovery" {
		m.mu.Unlock()
		return errf("No recovery card to answer.")
	}
	it.Status = "done"
	it.Streaming = false
	c.items[c.index[itemID]] = it
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	switch action {
	case "retry":
		return m.Retry(sessionID)
	case "continue":
		return m.ContinueAfterStop(sessionID)
	case "rewind":
		return m.Rewind(sessionID)
	case "dismiss":
		return nil
	default:
		return errf("Unknown recovery action.")
	}
}

// SetNextStep stores a short wrap-up suggestion for the context surface.
func (m *Manager) SetNextStep(sessionID, step string) {
	step = strings.TrimSpace(step)
	m.mu.Lock()
	c := m.get(sessionID)
	c.nextStep = step
	if step != "" {
		id := "next-" + shortID()
		it := Item{Kind: "nextstep", ID: id, Name: "Next", Text: step, Status: "pending"}
		c.push(it)
		m.markDirty(sessionID, it)
	}
	st := m.snapshotLocked(c)
	m.mu.Unlock()
	m.emitState(sessionID, st)
	m.scheduleFlush()
}

func (m *Manager) failTurn(sessionID, userID, msg string) {
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	c.working = false
	c.canRetry = c.lastPrompt != ""
	c.activity = ""
	m.finishThinkingLocked(c)
	if c.side {
		c.err = msg
		errItem := Item{Kind: "error", ID: "err-" + userID, Text: msg}
		c.push(errItem)
		m.markDirty(sessionID, errItem)
	} else {
		// One card says what failed and offers retry; no banner or extra row.
		c.err = ""
	}
	it := m.upsertRecoveryLocked(c, "Couldn't send", msg)
	c.failure = mergeFailure(c.failure, FailureOf(it))
	turn, fire := m.turnChangeLocked(c, was)
	turn.Failed = msg
	emitID := sessionID
	isSide := c.side
	if isSide {
		emitID = strings.TrimSuffix(sessionID, "\x00side")
		if emitID == sessionID {
			emitID = strings.Split(sessionID, "\x00")[0]
		}
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	falseWorking := false
	if isSide {
		m.emitEvent(Event{Type: "side-working", SessionID: emitID, Working: &falseWorking})
		m.emitEvent(Event{Type: "side-error", SessionID: emitID, Error: msg})
	} else {
		m.emitEvent(Event{Type: "working", SessionID: emitID, Seq: st.Seq, Working: &falseWorking})
		m.emitMeta(emitID, st)
	}
	m.scheduleFlush()
	m.fireTurn(turn, fire)
}

// DefaultRecoveryActions is the calm recovery button set.
func DefaultRecoveryActions() []RecoveryAction {
	return []RecoveryAction{
		{ID: "retry", Label: "Retry"},
		{ID: "continue", Label: "Continue"},
		{ID: "rewind", Label: "Rewind"},
		{ID: "dismiss", Label: "Dismiss"},
	}
}
