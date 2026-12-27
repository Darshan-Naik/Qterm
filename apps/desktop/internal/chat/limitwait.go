package chat

import (
	"slices"
	"strings"
	"time"
)

// CarryOn is what a retry says when the turn it retries had already got
// somewhere: sending the message again would have the agent start over.
const CarryOn = "Continue from where you left off."

// UsageLimit is set on the notice that a usage limit was hit.
type UsageLimit struct {
	// When it resets, epoch milliseconds.
	ResetsAt int64 `json:"resetsAt"`
	// The turn carries on by itself when it resets.
	AutoContinue bool `json:"autoContinue"`
}

// LimitWait is a session waiting for its agent's usage limit to reset, to be
// carried on then. Whoever set the manager up keeps it (see SetLimitKeeper), so
// it outlives the app.
type LimitWait struct {
	// At is when the limit resets, epoch milliseconds.
	At int64
	// ItemID is the notice that said so.
	ItemID string
}

// LimitKeeper keeps which sessions wait for a limit. Both are called with the
// manager's lock held, so neither may call back into it.
type LimitKeeper struct {
	Load func(sessionID string) *LimitWait
	Save func(sessionID string, wait *LimitWait)
}

// SetLimitKeeper sets where waits are kept between launches.
func (m *Manager) SetLimitKeeper(k LimitKeeper) {
	m.mu.Lock()
	m.limits = k
	m.mu.Unlock()
}

// SetAutoContinue has a turn the usage limit stopped carry on by itself once
// the limit resets, or with on false, not after all.
func (m *Manager) SetAutoContinue(sessionID, itemID string, on bool) error {
	m.mu.Lock()
	defer m.scheduleFlush()
	defer m.mu.Unlock()
	c, open := m.chats[sessionID]
	if !open {
		if on {
			return errf("The session isn’t open.")
		}
		// Not opened since the app started: only the wait is there to end.
		if m.limits.Load != nil && m.limits.Load(sessionID) != nil {
			m.limits.Save(sessionID, nil)
		}
		return nil
	}
	it, found := m.itemByID(c, itemID)
	if on && (!found || it.Limit == nil) {
		return errf("That notice is gone.")
	}
	m.cancelWaitLocked(c)
	if on {
		m.setWaitLocked(c, &LimitWait{At: it.Limit.ResetsAt, ItemID: itemID})
		m.markAutoContinueLocked(c, itemID, true)
	}
	return nil
}

// SetLimitReset puts when a limit resets on the item that reported it, for an
// agent that didn't say. False when the conversation has moved on meanwhile.
func (m *Manager) SetLimitReset(sessionID, itemID string, resetsAt int64) bool {
	m.mu.Lock()
	defer m.scheduleFlush()
	defer m.mu.Unlock()
	c, ok := m.chats[sessionID]
	if !ok || c.working {
		return false
	}
	it, found := m.itemByID(c, itemID)
	if !found {
		return false
	}
	if resetsAt > 0 && (it.Limit == nil || it.Limit.ResetsAt < resetsAt) {
		it.Limit = &UsageLimit{ResetsAt: resetsAt}
		c.items[c.index[itemID]] = it
		m.markDirty(c.sessionID, it)
	}
	return true
}

// HurryLimitWait brings a session's wait forward: the limit went before its time.
func (m *Manager) HurryLimitWait(sessionID string, at time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var wait *LimitWait
	c, open := m.chats[sessionID]
	if open {
		wait = c.wait
	} else if m.limits.Load != nil {
		wait = m.limits.Load(sessionID)
	}
	if wait == nil || wait.At <= at.UnixMilli() {
		return
	}
	sooner := &LimitWait{At: at.UnixMilli(), ItemID: wait.ItemID}
	if open {
		m.setWaitLocked(c, sooner)
		return
	}
	m.limits.Save(sessionID, sooner)
}

// ResumeAfterLimit goes on from where a usage limit stopped the agent: it has
// reset, or the user says to try. If it is still there the turn fails the same
// way, and waits again.
func (m *Manager) ResumeAfterLimit(sessionID string) error {
	return m.tryAgain(sessionID, true)
}

// tryAgain sends what a retry says, ahead of anything sent meanwhile.
func (m *Manager) tryAgain(sessionID string, afterLimit bool) error {
	m.mu.Lock()
	defer m.scheduleFlush()
	c := m.get(sessionID)
	afterLimit = afterLimit || c.wait != nil
	m.cancelWaitLocked(c)
	// Only a conversation still where the failure left it.
	if c.working || c.draining || len(c.approvals) > 0 {
		m.mu.Unlock()
		return nil
	}
	c.outOfPlan, c.queueHeld = false, false
	c.resumed = c.resumed || afterLimit
	prompt, images, ok := retryPromptLocked(c)
	if len(c.queue) > 0 {
		if ok {
			c.queue = slices.Insert(c.queue, 0, queuedPrompt{id: shortID(), text: prompt, images: images})
		}
		m.mu.Unlock()
		m.drainQueue(sessionID)
		return nil
	}
	m.mu.Unlock()
	if !ok {
		return errf("Nothing to retry.")
	}
	return m.SendWith(sessionID, prompt, Delivery{Images: images})
}

func (m *Manager) setWaitLocked(c *chat, wait *LimitWait) {
	if c.wait == nil && wait == nil {
		return
	}
	c.wait = wait
	if m.limits.Save != nil {
		m.limits.Save(c.sessionID, wait)
	}
}

// cancelWaitLocked: the user took the conversation up themselves, or another
// agent has it now, so nothing is left to carry on.
func (m *Manager) cancelWaitLocked(c *chat) {
	if c.wait == nil {
		return
	}
	m.markAutoContinueLocked(c, c.wait.ItemID, false)
	m.setWaitLocked(c, nil)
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

// waitsForLimitLocked: anything sent to the agent now would only fail.
func (c *chat) waitsForLimitLocked() bool {
	// The limit of the agent it has is no reason for the next one to wait.
	return c.next == nil && c.wait != nil && time.Now().UnixMilli() < c.wait.At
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
			// Its images went with the app that sent them.
			if c.items[at].ImageCount > 0 {
				return CarryOn, nil, true
			}
		}
	}
	if prompt == "" {
		return "", nil, false
	}
	return prompt, c.lastImages, true
}
