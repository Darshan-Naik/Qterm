package chat

import "strings"

// SideSnapshot returns the side (lookup) chat timeline for a session.
func (m *Manager) SideSnapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := sideKey(sessionID)
	c, ok := m.chats[key]
	if !ok {
		return State{SessionID: sessionID, Items: []Item{}}
	}
	st := m.snapshotLocked(c)
	st.SessionID = sessionID
	return st
}

// SideSend appends a lookup-only prompt on the side timeline and delivers it.
// The delivered text asks the agent to answer without changing files.
func (m *Manager) SideSend(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	framed := "Side chat lookup only. Answer briefly. Do not edit files, run shell commands that change state, or apply patches unless I confirm in the main chat.\n\n" + prompt
	m.mu.Lock()
	c := m.ensureSide(sessionID)
	id := shortID()
	item := Item{Kind: "user", ID: id, Text: prompt}
	c.index[id] = len(c.items)
	c.items = append(c.items, item)
	c.working = true
	c.lastPrompt = prompt
	c.canRetry = false
	c.err = ""
	c.activity = "thinking"
	c.thinkID = ""
	m.sideRoute[sessionID] = true
	m.markDirty(c.sessionID, item)
	if !m.isProviderBackedLocked(sessionID) {
		m.ensureThinkingLocked(c)
	}
	working := true
	m.mu.Unlock()
	m.emitEvent(Event{Type: "side-working", SessionID: sessionID, Working: &working})
	m.scheduleFlush()

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, framed, Delivery{}); err != nil {
		m.mu.Lock()
		delete(m.sideRoute, sessionID)
		m.mu.Unlock()
		m.failTurn(sideKey(sessionID), id, err.Error())
		return err
	}
	return nil
}

// ProposeSideChange creates an ask-before-change form on the main timeline.
func (m *Manager) ProposeSideChange(sessionID, summary, prompt string) (Item, error) {
	summary = strings.TrimSpace(summary)
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return Item{}, errf("Need a session and a change proposal.")
	}
	if summary == "" {
		summary = firstLine(prompt)
	}
	id := "form-" + shortID()
	it := Item{
		Kind:    "form",
		ID:      id,
		Name:    "Apply change?",
		Text:    "Side chat wants to send this to the main session. Confirm before anything runs.",
		Summary: summary,
		Status:  "pending",
		Code:    prompt,
		Fields: []FormField{
			{ID: "prompt", Label: "Prompt", Value: prompt, Required: true},
		},
		Actions: []RecoveryAction{
			{ID: "approve", Label: "Apply"},
			{ID: "deny", Label: "Keep as lookup"},
		},
	}
	// Always land on the main timeline, even if a side lookup turn is open.
	m.mu.Lock()
	c := m.get(sessionID)
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return it, nil
}

// RespondForm resolves an ask-before-change form. Approving delivers the prompt on main.
func (m *Manager) RespondForm(sessionID, itemID string, approved bool) error {
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "form" {
		m.mu.Unlock()
		return errf("No form to answer.")
	}
	prompt := strings.TrimSpace(it.Code)
	if prompt == "" {
		prompt = strings.TrimSpace(it.Summary)
	}
	if approved {
		it.Status = "approved"
	} else {
		it.Status = "denied"
	}
	it.Streaming = false
	c.items[c.index[itemID]] = it
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	if !approved {
		return nil
	}
	if prompt == "" {
		return errf("Nothing to apply.")
	}
	return m.Send(sessionID, prompt)
}
