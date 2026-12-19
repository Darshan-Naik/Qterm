package chat

import (
	"strings"
	"time"
)

// CarryOn is what a retry says when the turn it retries had already got
// somewhere: sending the message again would have the agent start over.
const CarryOn = "Continue from where you left off."

// LimitResetSlack is how long after a usage limit's reset time the turn is
// carried on, so the agent's service has surely let it go.
const LimitResetSlack = 45 * time.Second

// UsageLimit is set on the notice that a usage limit was hit.
type UsageLimit struct {
	// When it resets, epoch milliseconds.
	ResetsAt int64 `json:"resetsAt"`
	// The turn carries on by itself when it resets (while the app is open).
	AutoContinue bool `json:"autoContinue"`
}

type autoContinue struct {
	itemID string
	timer  *time.Timer
}

// SetAutoContinue has a turn the usage limit stopped carry on by itself once
// the limit resets, or with on false, not after all. Held in memory: it only
// happens while the app is open.
func (m *Manager) SetAutoContinue(sessionID, itemID string, on bool) error {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok {
		m.mu.Unlock()
		return errf("The session isn’t open.")
	}
	it, found := m.itemByID(c, itemID)
	if !found || it.Kind != "notice" || it.Limit == nil {
		m.mu.Unlock()
		return errf("That notice is gone.")
	}
	m.cancelAutoContinueLocked(c)
	if on {
		wait := time.Until(time.UnixMilli(it.Limit.ResetsAt)) + LimitResetSlack
		if wait < 0 {
			wait = 0
		}
		ac := &autoContinue{itemID: itemID}
		ac.timer = time.AfterFunc(wait, func() { m.fireAutoContinue(sessionID, ac) })
		c.autoContinue = ac
		m.markAutoContinueLocked(c, itemID, true)
	}
	m.mu.Unlock()
	m.scheduleFlush()
	return nil
}

func (m *Manager) fireAutoContinue(sessionID string, ac *autoContinue) {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok || c.autoContinue != ac {
		m.mu.Unlock()
		return
	}
	c.autoContinue = nil
	m.markAutoContinueLocked(c, ac.itemID, false)
	// Only into a conversation still waiting where the limit left it.
	idle := !c.busyLocked()
	m.mu.Unlock()
	m.scheduleFlush()
	if idle {
		_ = m.Retry(sessionID)
	}
}

func (m *Manager) markAutoContinueLocked(c *chat, itemID string, on bool) {
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Limit == nil || it.Limit.AutoContinue == on {
		return
	}
	limit := *it.Limit
	limit.AutoContinue = on
	it.Limit = &limit
	c.items[c.index[itemID]] = it
	m.markDirty(c.sessionID, it)
}

// cancelAutoContinueLocked: the user took the conversation up themselves
// (or it is going away), so nothing is left to carry on.
func (m *Manager) cancelAutoContinueLocked(c *chat) {
	if c.autoContinue == nil {
		return
	}
	c.autoContinue.timer.Stop()
	m.markAutoContinueLocked(c, c.autoContinue.itemID, false)
	c.autoContinue = nil
}

// retryPromptLocked is what a retry sends: the last message once more when
// nothing came of it, otherwise a nudge to carry on.
func retryPromptLocked(c *chat) (string, []Image, bool) {
	at := -1
	for i := len(c.items) - 1; i >= 0; i-- {
		if c.items[i].Kind == "user" {
			at = i
			break
		}
	}
	prompt := strings.TrimSpace(c.lastPrompt)
	if at < 0 && prompt == "" {
		return "", nil, false
	}
	if at >= 0 {
		for _, it := range c.items[at+1:] {
			if it.Kind == "assistant" || it.Kind == "tool" {
				return CarryOn, nil, true
			}
		}
		if prompt == "" {
			prompt = strings.TrimSpace(c.items[at].Text)
		}
	}
	if prompt == "" {
		return "", nil, false
	}
	return prompt, c.lastImages, true
}
