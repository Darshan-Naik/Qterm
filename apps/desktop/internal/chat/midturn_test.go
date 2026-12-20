package chat

import "testing"

func TestMidTurnChangesRideOnTheSnapshot(t *testing.T) {
	m, _ := queueManager()
	if m.Snapshot("s1").MidTurnChanges != nil {
		t.Fatal("absent until an agent is running")
	}
	m.SetMidTurnChanges("s1", &MidTurnChanges{PermissionMode: true})
	got := m.Snapshot("s1").MidTurnChanges
	if got == nil || !got.PermissionMode || got.Model || got.Effort {
		t.Fatalf("snapshot carries what applies mid-turn: %+v", got)
	}
	m.SetMidTurnChanges("s1", nil)
	if m.Snapshot("s1").MidTurnChanges != nil {
		t.Fatal("cleared when the agent closes")
	}
}
