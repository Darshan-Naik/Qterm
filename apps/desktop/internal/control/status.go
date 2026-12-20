package control

import (
	"sync"
	"time"
)

// blocking notifications mean the agent waits on a human.
var blockingNotifications = map[string]struct{}{
	"permission_prompt":          {},
	"elicitation_dialog":         {},
	"elicitation_url_dialog":     {},
	"agent_needs_input":          {},
	"quota_auto_resume_stale":    {},
	"quota_auto_resume_disabled": {},
}

type statusEntry struct {
	working       bool
	awaitingInput bool
	tool          string
	compacting    bool
	lastEventAt   int64
	subagents     int
}

// StatusProjection tracks per-session agent status from hook events.
type StatusProjection struct {
	mu      sync.Mutex
	entries map[string]*statusEntry
	waiters map[string][]chan struct{}
	alive   func(sessionID string) bool
}

// NewStatus builds a projection. alive reports whether the PTY (or chat) is up.
func NewStatus(alive func(sessionID string) bool) *StatusProjection {
	if alive == nil {
		alive = func(string) bool { return false }
	}
	return &StatusProjection{
		entries: make(map[string]*statusEntry),
		waiters: make(map[string][]chan struct{}),
		alive:   alive,
	}
}

func (p *StatusProjection) entry(id string) *statusEntry {
	e, ok := p.entries[id]
	if !ok {
		e = &statusEntry{}
		p.entries[id] = e
	}
	return e
}

// Snapshot returns current status for a session.
func (p *StatusProjection) Snapshot(sessionID string) SessionStatus {
	p.mu.Lock()
	defer p.mu.Unlock()
	e := p.entry(sessionID)
	return SessionStatus{
		Alive:         p.alive(sessionID),
		Working:       e.working,
		AwaitingInput: e.awaitingInput,
		Tool:          e.tool,
		Subagents:     e.subagents,
		Compacting:    e.compacting,
		LastEventAt:   e.lastEventAt,
	}
}

// AwaitingInput is true when the agent is blocked on the user.
func (p *StatusProjection) AwaitingInput(sessionID string) bool {
	return p.Snapshot(sessionID).AwaitingInput
}

// WorkingSessionIDs returns live sessions whose agent is currently working.
func (p *StatusProjection) WorkingSessionIDs() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []string
	for id, e := range p.entries {
		if e != nil && e.working && p.alive(id) {
			out = append(out, id)
		}
	}
	return out
}

// AwaitingSessionIDs returns live sessions whose agent is blocked on user input.
func (p *StatusProjection) AwaitingSessionIDs() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []string
	for id, e := range p.entries {
		if e != nil && e.awaitingInput && p.alive(id) {
			out = append(out, id)
		}
	}
	return out
}

// Observe applies a hook-like event. event is a coarse type:
// start | stop | tool_start | tool_end | needs_input | clear_input | notify.
func (p *StatusProjection) Observe(sessionID, event, detail string) {
	if sessionID == "" {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	e := p.entry(sessionID)
	e.lastEventAt = time.Now().UnixMilli()
	switch event {
	case "start":
		e.working = true
		e.awaitingInput = false
		e.tool = ""
	case "stop":
		e.working = false
		e.tool = ""
		e.compacting = false
	case "tool_start":
		e.working = true
		e.tool = detail
	case "tool_end":
		e.tool = ""
	case "needs_input":
		e.awaitingInput = true
		e.working = false
	case "clear_input":
		e.awaitingInput = false
	case "notify":
		if _, ok := blockingNotifications[detail]; ok || detail == "" {
			e.awaitingInput = true
			e.working = false
		}
	}
	if waiters := p.waiters[sessionID]; len(waiters) > 0 {
		for _, ch := range waiters {
			select {
			case ch <- struct{}{}:
			default:
			}
			close(ch)
		}
		delete(p.waiters, sessionID)
	}
}

// WaitForEvent blocks until the session emits any observed event or timeout.
func (p *StatusProjection) WaitForEvent(sessionID string, timeout time.Duration) bool {
	if sessionID == "" {
		return false
	}
	ch := make(chan struct{}, 1)
	p.mu.Lock()
	if e := p.entries[sessionID]; e != nil && e.lastEventAt > 0 {
		p.mu.Unlock()
		return true
	}
	p.waiters[sessionID] = append(p.waiters[sessionID], ch)
	p.mu.Unlock()

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case <-ch:
		return true
	case <-timer.C:
		p.mu.Lock()
		list := p.waiters[sessionID]
		out := list[:0]
		for _, w := range list {
			if w != ch {
				out = append(out, w)
			}
		}
		if len(out) == 0 {
			delete(p.waiters, sessionID)
		} else {
			p.waiters[sessionID] = out
		}
		p.mu.Unlock()
		return false
	}
}

// WaitForChange blocks until the session status differs from baseline or timeout.
// until may be "" (any change), "idle" (not working), "awaiting" (needs input),
// or "working" (turn in progress).
func (p *StatusProjection) WaitForChange(sessionID string, baseline SessionStatus, until string, timeout time.Duration) (SessionStatus, bool) {
	if sessionID == "" {
		return SessionStatus{}, false
	}
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	deadline := time.Now().Add(timeout)
	for {
		cur := p.Snapshot(sessionID)
		if matchUntil(cur, baseline, until) {
			return cur, true
		}
		remain := time.Until(deadline)
		if remain <= 0 {
			return cur, false
		}
		wait := remain
		if wait > 250*time.Millisecond {
			wait = 250 * time.Millisecond
		}
		ch := make(chan struct{}, 1)
		p.mu.Lock()
		p.waiters[sessionID] = append(p.waiters[sessionID], ch)
		p.mu.Unlock()

		timer := time.NewTimer(wait)
		select {
		case <-ch:
			timer.Stop()
		case <-timer.C:
			p.mu.Lock()
			list := p.waiters[sessionID]
			out := list[:0]
			for _, w := range list {
				if w != ch {
					out = append(out, w)
				}
			}
			if len(out) == 0 {
				delete(p.waiters, sessionID)
			} else {
				p.waiters[sessionID] = out
			}
			p.mu.Unlock()
		}
	}
}

func matchUntil(cur, baseline SessionStatus, until string) bool {
	switch until {
	case "idle":
		return cur.Alive && !cur.Working && !cur.AwaitingInput
	case "awaiting", "needs_input":
		return cur.AwaitingInput
	case "working":
		return cur.Working
	case "dead":
		return !cur.Alive
	default:
		return cur.Working != baseline.Working ||
			cur.AwaitingInput != baseline.AwaitingInput ||
			cur.Tool != baseline.Tool ||
			cur.Compacting != baseline.Compacting ||
			cur.Alive != baseline.Alive ||
			cur.LastEventAt != baseline.LastEventAt
	}
}

// Clear drops projection state for a closed session.
func (p *StatusProjection) Clear(sessionID string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	delete(p.entries, sessionID)
	delete(p.waiters, sessionID)
}
