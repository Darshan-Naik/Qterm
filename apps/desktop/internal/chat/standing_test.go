package chat

import (
	"errors"
	"testing"
)

func TestSendIfFree(t *testing.T) {
	var got []string
	m := NewManager(nil, func(_, prompt string, d Delivery) error {
		got = append(got, prompt)
		return nil
	})
	if err := m.SendIfFree("s", "news"); err != nil {
		t.Fatal(err)
	}
	if err := m.SendIfFree("s", "more"); !errors.Is(err, ErrBusy) {
		t.Fatalf("mid-turn: %v", err)
	}
	if n := len(m.Snapshot("s").Items); n > 2 {
		t.Fatalf("a refused send left %d items", n)
	}
	m.SetWorking("s", false)
	m.AddApproval("s", Approval{ID: "a"})
	if err := m.SendIfFree("s", "x"); !errors.Is(err, ErrBusy) {
		t.Fatal("stopped on the user is not free")
	}
	m.RemoveApproval("s", "a")
	if err := m.SendIfFree("s", "again"); err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[1] != "again" {
		t.Fatalf("got %v", got)
	}
}

func TestHeldAndQueued(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	_, _ = m.SubmitUser("s", "one", nil)
	queued, _ := m.SubmitUser("s", "two", nil)
	if !queued || !m.HasQueued("s") || !m.WillContinue("s") {
		t.Fatal("the second should wait")
	}
	m.HoldQueue("s")
	if !m.IsHeld("s") {
		t.Fatal("held until the user says something")
	}
	if m.IsHeld("other") || m.HasQueued("other") {
		t.Fatal("an unknown session has neither")
	}
}

func TestNudgeOnlyIntoASteerableTurn(t *testing.T) {
	var now []bool
	m := NewManager(nil, func(_, _ string, d Delivery) error {
		now = append(now, d.Now)
		return nil
	})
	m.Nudge("s", "hurry")
	_ = m.Send("s", "go")
	m.Nudge("s", "hurry")
	if len(now) != 1 {
		t.Fatalf("an agent that can't be steered was nudged: %v", now)
	}
	m.SetSteers("s", true, nil)
	before := m.ItemCount("s")
	m.Nudge("s", "hurry")
	if len(now) != 2 || !now[1] || m.ItemCount("s") != before {
		t.Fatalf("deliveries %v, items %d", now, m.ItemCount("s"))
	}
}

func TestStepObserverHearsEachOwnStepOnce(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	steps := make(chan string, 8)
	m.SetStepObserver(func(_, tool string) { steps <- tool })
	_ = m.Send("s", "go")
	m.UpsertItem("s", Item{Kind: "tool", ID: "t1", Name: "Bash", Status: "running"})
	m.UpsertItem("s", Item{Kind: "tool", ID: "t1", Name: "Bash", Status: "done"})
	m.UpsertItem("s", Item{Kind: "tool", ID: "t2", Name: "Read", AgentID: "sub"})
	m.UpsertItem("s", Item{Kind: "assistant", ID: "a1", Text: "hi"})
	if got := <-steps; got != "Bash" {
		t.Fatalf("step %s", got)
	}
	if len(steps) != 0 {
		t.Fatalf("heard more than the agent's own step: %s", <-steps)
	}
}

func TestTurnThatNeverReachedTheAgentSaysWhy(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return errors.New("not installed") })
	var ends []TurnEvent
	m.SetTurnObserver(func(ev TurnEvent) {
		if !ev.Working {
			ends = append(ends, ev)
		}
	})
	_ = m.Send("s", "go")
	if len(ends) != 1 || ends[0].Failed != "not installed" {
		t.Fatalf("ends %+v", ends)
	}
}
