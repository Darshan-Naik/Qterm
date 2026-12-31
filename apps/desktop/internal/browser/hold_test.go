package browser

import (
	"slices"
	"testing"
	"time"
)

type heldPages struct {
	*holds
	clock time.Time
	state map[string]AgentState
	log   []string
}

func watchHolds() *heldPages {
	p := &heldPages{clock: time.Unix(1000, 0), state: map[string]AgentState{}}
	p.holds = newHolds(func(agent string) AgentState { return p.state[agent] }, func(tab string, held bool) {
		if held {
			p.log = append(p.log, "+"+tab)
		} else {
			p.log = append(p.log, "-"+tab)
		}
	})
	p.now = func() time.Time { return p.clock }
	// The tests check by hand.
	p.ticking = true
	return p
}

// after moves the clock and checks, as the ticker would.
func (p *heldPages) after(d time.Duration) *heldPages {
	p.clock = p.clock.Add(d)
	p.check()
	return p
}

func (p *heldPages) wants(t *testing.T, what string, log ...string) {
	t.Helper()
	if !slices.Equal(p.log, log) {
		t.Fatalf("%s: got %v, want %v", what, p.log, log)
	}
}

func TestHoldLastsTheTurnAndAMinute(t *testing.T) {
	p := watchHolds()
	p.state["a"] = AgentState{Up: true, InTurn: true}
	p.touch("t", "a")
	p.touch("t", "a")
	p.wants(t, "held once", "+t")
	p.after(9 * time.Minute)
	p.wants(t, "a long turn", "+t")
	p.touch("t", "a")
	p.state["a"] = AgentState{Up: true}
	p.after(59 * time.Second)
	p.wants(t, "just at rest", "+t")
	p.after(2 * time.Second)
	p.wants(t, "a minute after the turn", "+t", "-t")
	if p.check() {
		t.Fatal("nothing left to check on")
	}
}

func TestHoldOutlivesAPauseBetweenTools(t *testing.T) {
	p := watchHolds()
	p.state["a"] = AgentState{Up: true, InTurn: true}
	p.touch("t", "a")
	for range 5 {
		p.state["a"] = AgentState{Up: true}
		p.after(40 * time.Second)
		p.state["a"] = AgentState{Up: true, InTurn: true}
		p.after(time.Second)
	}
	p.wants(t, "never a minute at rest", "+t")
}

func TestHoldEndsTenMinutesFromTheLastUse(t *testing.T) {
	for name, state := range map[string]AgentState{
		"waiting on the user all night": {Up: true, InTurn: true},
		"left a dev server running":     {Up: true, Background: true},
		"says nothing of its turns":     {Up: true},
	} {
		t.Run(name, func(t *testing.T) {
			p := watchHolds()
			p.state["a"] = state
			p.touch("t", "a")
			p.after(9 * time.Minute)
			p.touch("t", "a")
			p.after(9 * time.Minute)
			p.wants(t, "used since", "+t")
			p.after(time.Minute)
			p.wants(t, "idle", "+t", "-t")
		})
	}
}

func TestHoldKeepsBackgroundWorkPastTheTurn(t *testing.T) {
	p := watchHolds()
	p.state["a"] = AgentState{Up: true, InTurn: true}
	p.touch("t", "a")
	p.state["a"] = AgentState{Up: true, Background: true}
	p.after(5 * time.Minute)
	p.wants(t, "still has work out", "+t")
	p.state["a"] = AgentState{Up: true}
	p.after(time.Second)
	p.wants(t, "that ended long after the turn", "+t", "-t")
}

func TestHoldEndsWithTheAgentOrTheTab(t *testing.T) {
	p := watchHolds()
	p.state["a"] = AgentState{Up: true, InTurn: true}
	p.touch("t1", "a")
	p.touch("t2", "a")
	p.drop("t1")
	p.drop("t1")
	p.wants(t, "tab closed", "+t1", "+t2", "-t1")
	p.state["a"] = AgentState{}
	p.after(time.Second)
	p.wants(t, "process ended", "+t1", "+t2", "-t1", "-t2")
}

func TestHoldIsSharedByAgents(t *testing.T) {
	p := watchHolds()
	p.state["a"] = AgentState{Up: true, InTurn: true}
	p.state["b"] = AgentState{Up: true, InTurn: true}
	p.touch("t", "a")
	p.touch("t", "b")
	delete(p.state, "a")
	p.after(time.Second)
	p.wants(t, "one of two left", "+t")
	delete(p.state, "b")
	p.after(time.Second)
	p.wants(t, "both left", "+t", "-t")
}
