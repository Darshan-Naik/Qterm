package chat

import (
	"testing"
	"time"
)

func TestActivityFollowsTheMainTimeline(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	if _, ok := m.Activity("s1"); ok {
		t.Fatal("no chat, yet it answers")
	}
	m.SetWorking("s1", true)
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Name: "Bash", Status: "running"})
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t2", Name: "Read", Status: "done"})
	m.SetBackgroundTasks("s1", []BackgroundTask{{ID: "a", Kind: "agent"}, {ID: "b", Kind: "command"}, {ID: "c", Kind: "other"}})
	m.AddApproval("s1", Approval{ID: "p"})
	got, _ := m.Activity("s1")
	want := Activity{Working: true, Approvals: 1, Agents: 1, Commands: 2, Tool: "Bash"}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func TestAgentGoneEndsWhatItHadUnderWay(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	var turns []TurnEvent
	m.SetTurnObserver(func(ev TurnEvent) { turns = append(turns, ev) })
	m.SetWorking("s1", true)
	m.SetBackgroundTasks("s1", []BackgroundTask{{ID: "a", Kind: "agent"}})
	m.AgentGone("s1")
	m.AgentGone("s1")
	if got, _ := m.Activity("s1"); got != (Activity{}) {
		t.Fatalf("got %+v", got)
	}
	if len(turns) != 2 || turns[1].Working || !turns[1].Gone {
		t.Fatalf("turns: %+v", turns)
	}
}

func TestStoppedTurnIsNotAFinishedOne(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	var last TurnEvent
	m.SetTurnObserver(func(ev TurnEvent) { last = ev })
	m.SetWorking("s1", true)
	m.NoteStopping("s1")
	m.SetWorking("s1", false)
	if !last.Interrupted {
		t.Fatalf("stopped by the user: %+v", last)
	}
	m.SetWorking("s1", true)
	m.SetWorking("s1", false)
	if last.Interrupted {
		t.Fatalf("the next turn finished: %+v", last)
	}
}

func TestABackgroundTaskIsTimedFromWhenItWasFirstHeardOf(t *testing.T) {
	m := NewManager(nil, nil)
	before := time.Now().UnixMilli()
	m.SetBackgroundTasks("s1", []BackgroundTask{{ID: "a"}})
	first := m.Snapshot("s1").BackgroundTasks[0].StartedAt
	if first < before {
		t.Fatalf("began %d, before it was heard of", first)
	}
	time.Sleep(5 * time.Millisecond)
	// Told again, with one more.
	m.SetBackgroundTasks("s1", []BackgroundTask{{ID: "a"}, {ID: "b"}})
	tasks := m.Snapshot("s1").BackgroundTasks
	if tasks[0].StartedAt != first || tasks[1].StartedAt <= first {
		t.Errorf("times moved: %+v", tasks)
	}
}
