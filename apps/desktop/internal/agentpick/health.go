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
	troubles map[string]Trouble // by Key
	works    map[string]bool
}

// NewHealth returns one that knows nothing yet.
func NewHealth() *Health {
	return &Health{now: time.Now, troubles: map[string]Trouble{}, works: map[string]bool{}}
}

// Key is what an agent's troubles are kept under: a limit or a sign-in is one
// account's, and says nothing about the next.
func Key(adapterID, account string) string {
	if account == "" {
		return adapterID
	}
	return adapterID + "@" + account
}

// Failed records why a turn failed on an agent. An error that says nothing
// about the agent itself is not kept.
func (h *Health) Failed(key string, f chat.Failure) {
	if key == "" || f.Kind == chat.FailureOther {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	t := Trouble{Kind: f.Kind, since: h.now()}
	if f.ResetsAt > 0 {
		t.Until = time.UnixMilli(f.ResetsAt)
	}
	h.troubles[key] = t
	delete(h.works, key)
}

// Works records that a turn went through on an agent.
func (h *Health) Works(key string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.troubles, key)
	h.works[key] = true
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
func (h *Health) Trouble(key string) (Trouble, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	t, ok := h.troubles[key]
	if !ok {
		return Trouble{}, false
	}
	if t.Kind == chat.FailureLimit {
		until := t.Until
		if until.IsZero() {
			until = t.since.Add(unknownLimit)
		}
		if h.now().After(until) {
			delete(h.troubles, key)
			return Trouble{}, false
		}
	}
	return t, true
}

func (h *Health) worked(key string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.works[key]
}

// Problem is what stands in the way of giving an agent work right now, in words
// for another agent; "" when nothing does.
func (h *Health) Problem(a Agent) string {
	if t, ok := h.Trouble(Key(a.ID, a.Account)); ok {
		return t.String()
	}
	if !a.Installed {
		return Trouble{Kind: chat.FailureNotInstalled}.String()
	}
	// Its CLI's word for it, unless it has been seen to work since.
	if a.SignedOut && !h.worked(Key(a.ID, a.Account)) {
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
			return "usage limit reached; resets " + Moment(t.Until)
		}
		return "usage limit reached"
	}
	return ""
}
