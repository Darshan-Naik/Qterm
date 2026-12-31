package managed

import "testing"

func TestABotsWorkerIsItsBots(t *testing.T) {
	o := Resolve(State{
		Bots:     []Bot{{ID: "b1", Name: "Scout", SessionID: "bot-sess"}},
		BotJobs:  []BotJob{{BotID: "b1", SessionID: "worker"}},
		Sessions: []Session{{ID: "helper", ParentID: "worker"}, {ID: "mine"}},
	})
	m := o.Of("worker")
	if m == nil || m.Kind != KindBot || !m.ReadOnly || m.OwnerSessionID != "bot-sess" {
		t.Fatalf("got %+v", m)
	}
	if m := o.Of("helper"); m == nil || !m.ReadOnly {
		t.Fatalf("what a worker starts goes with it: %+v", m)
	}
	if o.Of("bot-sess") != nil || !o.IsBotSession("bot-sess") || !o.Locked("bot-sess") {
		t.Fatal("a bot's own conversation isn't managed, and isn't the user's to remove")
	}
	if !o.ViewLocked("worker") || !o.ViewLocked("bot-sess") || o.ViewLocked("mine") {
		t.Fatal("bots run in the chat view")
	}
	if b, ok := o.BotOf("bot-sess"); !ok || b.ID != "b1" {
		t.Fatalf("own conversation: %+v", b)
	}
	if _, ok := o.BotOf("mine"); ok || o.IsManaged("mine") {
		t.Fatal("the user's own")
	}
}

func TestATeamMemberIsItsLeads(t *testing.T) {
	o := Resolve(State{
		Orchestrators: []Orchestrator{{ID: "t1", Title: "Ship", LeadSessionID: "lead"}},
		OrchestratorMembers: []OrchestratorMember{
			{OrchestratorID: "t1", SessionID: "lead", Role: LeadRoleName, State: "active"},
			{OrchestratorID: "t1", SessionID: "mem", Role: "member", State: "active"},
			{OrchestratorID: "t1", SessionID: "gone", Role: "member", State: "dismissed"},
		},
	})
	if o.Of("lead") != nil || !o.ViewLocked("lead") {
		t.Fatal("the user works through the lead")
	}
	if m := o.Of("mem"); m == nil || m.Kind != KindOrchestrator || m.ReadOnly {
		t.Fatalf("live member: %+v", m)
	}
	if m := o.Of("gone"); m == nil || !m.ReadOnly {
		t.Fatalf("dismissed: %+v", m)
	}
}

func TestWhatABotRunsInAProject(t *testing.T) {
	state := func(readOnly bool) State {
		return State{
			Bots:          []Bot{{ID: "b1", Name: "Scout", SessionID: "bot-sess"}},
			Orchestrators: []Orchestrator{{ID: "t1", Title: "Ship", LeadSessionID: "lead"}},
			OrchestratorMembers: []OrchestratorMember{
				{OrchestratorID: "t1", SessionID: "lead", Role: LeadRoleName, State: "active"},
				{OrchestratorID: "t1", SessionID: "mem", Role: "member", State: "active"},
			},
			Sessions: []Session{
				{ID: "run", RunBotID: "b1", RunReadOnly: readOnly},
				{ID: "task", ParentID: "run"},
				{ID: "lead", RunBotID: "b1", RunReadOnly: readOnly},
				{ID: "mem", ParentID: "lead"},
				{ID: "orphan", RunBotID: "gone", RunReadOnly: true},
				{ID: "a", ParentID: "b"}, {ID: "b", ParentID: "a"},
			},
		}
	}
	kept := Resolve(state(true))
	for _, id := range []string{"run", "task", "lead", "mem"} {
		if b, ok := kept.Keeper(id); !ok || b.ID != "b1" || !kept.IsReadOnly(id) {
			t.Errorf("%s is the bot's: %+v", id, kept.Of(id))
		}
	}
	if m := kept.Of("mem"); m.Kind != KindOrchestrator {
		t.Errorf("a member still answers to its lead: %+v", m)
	}
	if _, ok := kept.KeeperOfTeam("t1"); !ok {
		t.Error("the team goes with its lead")
	}
	if kept.IsManaged("orphan") {
		t.Error("its bot is gone, so it is the user's")
	}
	if kept.IsManaged("a") {
		t.Error("a loop of parents ends")
	}

	handed := Resolve(state(false))
	for _, id := range []string{"run", "task", "lead"} {
		if handed.IsManaged(id) {
			t.Errorf("%s was handed to the user: %+v", id, handed.Of(id))
		}
	}
	if m := handed.Of("mem"); m == nil || m.ReadOnly {
		t.Errorf("its lead's, and the user may talk to it: %+v", m)
	}
}
