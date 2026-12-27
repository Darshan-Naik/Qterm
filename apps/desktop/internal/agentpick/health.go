// Package agentpick is which agent a piece of work goes to when it isn't the
// user picking: what there is to pick from, whether a pick is good, whether the
// agent can take work right now, and how much it may do. Every tool that takes
// an agent asks here, so they all mean the same by it.
package agentpick

import (
	"sync"
	"time"

	"qterm/internal/chat"
)

// unknownLimit is how long a usage limit with no reset time is believed.
const unknownLimit = time.Hour

// Trouble is what is known to be wrong with an agent right now.
type Trouble struct {
	Kind chat.FailureKind
	// Until is when a limit resets, if the agent said.
	Until time.Time
	since time.Time
}

// Health is learnt from the turns that failed on each agent, so work isn't
// handed to one that would only fail the same way. In memory, and forgotten as
// soon as a turn goes through or the limit resets: a stale "signed out" would
// keep a working agent out of use. Safe for concurrent use.
type Health struct {
	mu       sync.Mutex
	now      func() time.Time
	troubles map[string]Trouble
	works    map[string]bool
}

// NewHealth returns one that knows nothing yet.
func NewHealth() *Health {
	return &Health{now: time.Now, troubles: map[string]Trouble{}, works: map[string]bool{}}
}

// Failed records why a turn failed on an agent. An error that says nothing
// about the agent itself is not kept.
func (h *Health) Failed(adapterID string, f chat.Failure) {
	if adapterID == "" || f.Kind == chat.FailureOther {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	t := Trouble{Kind: f.Kind, since: h.now()}
	if f.ResetsAt > 0 {
		t.Until = time.UnixMilli(f.ResetsAt)
	}
	h.troubles[adapterID] = t
	delete(h.works, adapterID)
}

// Works records that a turn went through on an agent.
func (h *Health) Works(adapterID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.troubles, adapterID)
	h.works[adapterID] = true
}

// SetupChanged forgets what an install or a sign-in may just have put right.
func (h *Health) SetupChanged() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for id, t := range h.troubles {
		if t.Kind != chat.FailureLimit {
			delete(h.troubles, id)
		}
	}
}

// Trouble is what is wrong with an agent, if anything is.
func (h *Health) Trouble(adapterID string) (Trouble, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	t, ok := h.troubles[adapterID]
	if !ok {
		return Trouble{}, false
	}
	if t.Kind == chat.FailureLimit {
		until := t.Until
		if until.IsZero() {
			until = t.since.Add(unknownLimit)
		}
		if h.now().After(until) {
			delete(h.troubles, adapterID)
			return Trouble{}, false
		}
	}
	return t, true
}

func (h *Health) worked(adapterID string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.works[adapterID]
}

// Problem is what stands in the way of giving an agent work right now, in words
// for another agent; "" when nothing does.
func (h *Health) Problem(a Agent) string {
	if t, ok := h.Trouble(a.ID); ok {
		return t.String()
	}
	if !a.Installed {
		return Trouble{Kind: chat.FailureNotInstalled}.String()
	}
	// Its CLI's word for it, unless it has been seen to work since.
	if a.SignedOut && !h.worked(a.ID) {
		return Trouble{Kind: chat.FailureSignIn}.String()
	}
	return ""
}

func (t Trouble) String() string {
	switch t.Kind {
	case chat.FailureSignIn:
		return "not signed in; only the user can fix that"
	case chat.FailureNotInstalled:
		return "not installed on this machine"
	case chat.FailureLimit:
		if !t.Until.IsZero() {
			return "usage limit reached; resets " + t.Until.Local().Format("Mon 3:04 PM")
		}
		return "usage limit reached"
	}
	return ""
}
