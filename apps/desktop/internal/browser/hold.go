package browser

import (
	"sync"
	"time"
)

// Keeps a page awake while an agent is using its tab.
//
// A page behind another tab, or in a window that is covered or put away, is
// told it is hidden: its timers slow down, it stops drawing, and whatever it
// does only while visible doesn't happen. An agent testing it can't tell, and
// reads the result as the page's own. So for as long as the agent is at work
// the page is treated as if it were in front.
//
// Longer than what the user sees of it (see presence): an agent waiting out a
// page's one-minute timer is still using it.

const (
	// However busy the agent is: a turn can wait all night on an approval, and
	// an awake page costs battery. Also all there is to go by for an agent
	// whose turns aren't reported, and for work left running after a turn
	// (which may be a dev server that never ends).
	holdIdle = 10 * time.Minute
	// How long an agent may look at rest before it counts as done. In a
	// terminal nothing says it is working between an approved tool finishing
	// and its next one starting.
	holdRest  = time.Minute
	holdCheck = time.Second
)

// AgentState is what a hold goes by.
type AgentState struct {
	// Up: its process is running.
	Up bool
	// InTurn: mid-turn, stopped on a question to the user included.
	InTurn bool
	// Background: it left something running that it will come back for.
	Background bool
}

type hold struct {
	usedAt time.Time
	// inTurnAt is when it was last seen mid-turn; zero when it never was.
	inTurnAt time.Time
}

// holds keeps who holds which tab; one can be used by more than one agent.
// apply is called in order, once as a tab's first hold begins and once as its
// last ends.
type holds struct {
	look  func(agent string) AgentState
	apply func(tabID string, held bool)
	now   func() time.Time

	mu      sync.Mutex
	tabs    map[string]map[string]hold
	ticking bool
}

func newHolds(look func(string) AgentState, apply func(string, bool)) *holds {
	return &holds{look: look, apply: apply, now: time.Now, tabs: map[string]map[string]hold{}}
}

// touch notes that an agent used the tab, in whatever way.
func (h *holds) touch(tabID, agent string) {
	inTurn := h.look(agent).InTurn
	h.mu.Lock()
	defer h.mu.Unlock()
	by := h.tabs[tabID]
	if by == nil {
		by = map[string]hold{}
		h.tabs[tabID] = by
		h.apply(tabID, true)
	}
	now := h.now()
	next := hold{usedAt: now, inTurnAt: by[agent].inTurnAt}
	if inTurn {
		next.inTurnAt = now
	}
	by[agent] = next
	if !h.ticking {
		h.ticking = true
		go h.tick()
	}
}

// drop forgets a closed tab.
func (h *holds) drop(tabID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.dropLocked(tabID)
}

func (h *holds) dropLocked(tabID string) {
	if h.tabs[tabID] != nil {
		delete(h.tabs, tabID)
		h.apply(tabID, false)
	}
}

// tick checks on the holds while there are any.
func (h *holds) tick() {
	t := time.NewTicker(holdCheck)
	defer t.Stop()
	for range t.C {
		if !h.check() {
			return
		}
	}
}

// check lets go of what is no longer used and reports whether any hold is left.
func (h *holds) check() bool {
	// Agents are looked at without the lock: what answers has locks of its own.
	states := map[string]AgentState{}
	for _, agent := range h.agents() {
		states[agent] = h.look(agent)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	now := h.now()
	for tabID, by := range h.tabs {
		for agent, use := range by {
			state, seen := states[agent]
			if !seen {
				continue
			}
			if state.InTurn {
				use.inTurnAt = now
				by[agent] = use
			}
			if use.over(state, now) {
				delete(by, agent)
			}
		}
		if len(by) == 0 {
			h.dropLocked(tabID)
		}
	}
	h.ticking = len(h.tabs) > 0
	return h.ticking
}

func (h *holds) agents() []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	var out []string
	for _, by := range h.tabs {
		for agent := range by {
			out = append(out, agent)
		}
	}
	return out
}

func (u hold) over(state AgentState, now time.Time) bool {
	if !state.Up || now.Sub(u.usedAt) >= holdIdle {
		return true
	}
	if u.inTurnAt.IsZero() || state.Background {
		return false
	}
	return now.Sub(u.inTurnAt) >= holdRest
}

// SetAgentLook says how the manager finds out what an agent is doing. Call it
// before any agent uses a tab.
func (m *Manager) SetAgentLook(look func(agent string) AgentState) { m.holds.look = look }

func (m *Manager) holdPage(tabID string, held bool) {
	if held {
		surface, err := m.ensurePage(tabID)
		if err != nil {
			return
		}
		surface.HoldPage(tabID, true)
		return
	}
	m.mu.Lock()
	surface, created := m.surface, m.created[tabID]
	m.mu.Unlock()
	if surface != nil && created {
		surface.HoldPage(tabID, false)
	}
}
