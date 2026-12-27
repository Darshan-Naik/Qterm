package bots

import (
	"testing"
	"time"
)

type fakeClock struct{ at time.Time }

func (c *fakeClock) now() time.Time          { return c.at }
func (c *fakeClock) advance(d time.Duration) { c.at = c.at.Add(d) }

func newBudgetTest() (*Budgets, *fakeClock) {
	c := &fakeClock{at: time.Unix(1_700_000_000, 0)}
	return NewBudgets(c.now), c
}

func TestBudgetNudgesOnceThenRefuses(t *testing.T) {
	b, _ := newBudgetTest()
	b.Follow("s", TurnWorking)
	nudges := 0
	for i := 0; i < maxSteps; i++ {
		if why := b.Refuse("s", "Bash"); why != "" {
			t.Fatalf("step %d refused: %s", i, why)
		}
		if b.Step("s", "Bash") {
			nudges++
			if i+1 != nudgeSteps {
				t.Fatalf("nudged at step %d, want %d", i+1, nudgeSteps)
			}
		}
	}
	if nudges != 1 {
		t.Fatalf("nudged %d times", nudges)
	}
	if b.Refuse("s", "Bash") == "" {
		t.Fatal("a step past the budget should be refused")
	}
	for _, tool := range []string{"bot_dispatch", "mcp__qterm__bot_dispatch", "mcp__qterm__spawn_session", "mcp__qterm__create_schedule", "automations_create", "ToolSearch"} {
		if b.Refuse("s", tool) != "" {
			t.Fatalf("%s hands work over, so it is never refused", tool)
		}
	}
	// The next turn starts afresh.
	b.Follow("s", TurnIdle)
	b.Follow("s", TurnWorking)
	if b.Refuse("s", "Bash") != "" {
		t.Fatal("a new turn has a new budget")
	}
}

func TestBudgetTime(t *testing.T) {
	b, clock := newBudgetTest()
	b.Follow("s", TurnWorking)
	clock.advance(maxTime + time.Second)
	// A slow start alone doesn't refuse the first few steps.
	for i := 0; i < minStepsBeforeRefusing; i++ {
		if b.Refuse("s", "Read") != "" {
			t.Fatalf("step %d refused on time alone", i)
		}
	}
	if b.Refuse("s", "Read") == "" {
		t.Fatal("out of time and past the first steps: should refuse")
	}
}

func TestBudgetWaitingOnUserStopsTheClock(t *testing.T) {
	b, clock := newBudgetTest()
	b.Follow("s", TurnWorking)
	b.Follow("s", TurnWaiting)
	clock.advance(time.Hour)
	b.Follow("s", TurnWorking)
	if b.Step("s", "Read") {
		t.Fatal("time spent waiting on the user is not the bot being slow")
	}
}

func TestBudgetRenew(t *testing.T) {
	b, _ := newBudgetTest()
	b.Renew("s") // nothing under way
	if b.Step("s", "Bash") {
		t.Fatal("no turn, no budget")
	}
	b.Follow("s", TurnWorking)
	for i := 0; i < maxSteps; i++ {
		b.Refuse("s", "Bash")
	}
	b.Renew("s")
	if b.Refuse("s", "Bash") != "" {
		t.Fatal("a new ask mid-turn has its own budget")
	}
}
