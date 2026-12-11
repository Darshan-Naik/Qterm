package managed

import "testing"

func TestOf_BotWorker(t *testing.T) {
	state := State{
		Bots:    []Bot{{ID: "b1", Name: "Scout", SessionID: "bot-sess"}},
		BotJobs: []BotJob{{BotID: "b1", SessionID: "worker"}},
	}
	m := Of(state, "worker")
	if m == nil || m.Kind != "bot" || !m.ReadOnly || m.OwnerSessionID != "bot-sess" {
		t.Fatalf("got %+v", m)
	}
	if Of(state, "bot-sess") != nil {
		t.Fatal("bot own session should not be managed")
	}
	if !IsBotSession(state, "bot-sess") {
		t.Fatal("expected bot session")
	}
	if !ViewLocked(state, "worker") || !ViewLocked(state, "bot-sess") {
		t.Fatal("expected view lock")
	}
}

func TestOf_TaskMember(t *testing.T) {
	state := State{
		Tasks: []Task{{ID: "t1", Title: "Ship", LeadSessionID: "lead"}},
		TaskMembers: []TaskMember{
			{TaskID: "t1", SessionID: "lead", Role: LeadRoleName, State: "active"},
			{TaskID: "t1", SessionID: "mem", Role: "worker", State: "active"},
			{TaskID: "t1", SessionID: "gone", Role: "worker", State: "dismissed"},
		},
	}
	if Of(state, "lead") != nil {
		t.Fatal("lead should not be managed")
	}
	m := Of(state, "mem")
	if m == nil || m.Kind != "task" || m.ReadOnly {
		t.Fatalf("live member: %+v", m)
	}
	d := Of(state, "gone")
	if d == nil || !d.ReadOnly {
		t.Fatalf("dismissed: %+v", d)
	}
}
