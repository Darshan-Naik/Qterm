package chat

import (
	"sync"
	"testing"
	"time"
)

func TestUserMessageAndUnsettled(t *testing.T) {
	m := NewManager(nil, nil)
	m.MergeHistory("s1", []Item{
		{Kind: "user", ID: "u1", Text: "first", UUID: "uuid-1"},
		{Kind: "assistant", ID: "a1", Text: "reply"},
	})

	uuid, text, ok := m.UserMessage("s1", "u1")
	if !ok || uuid != "uuid-1" || text != "first" {
		t.Fatalf("UserMessage = (%q, %q, %v)", uuid, text, ok)
	}
	if _, _, ok := m.UserMessage("s1", "a1"); ok {
		t.Fatal("assistant item must not match UserMessage")
	}
	if m.IsUnsettled("s1") {
		t.Fatal("idle session should be settled")
	}

	m.SetWorking("s1", true)
	if !m.IsUnsettled("s1") {
		t.Fatal("working session should be unsettled")
	}
	m.SetWorking("s1", false)
	m.AddApproval("s1", Approval{ID: "ap1", Title: "Edit"})
	if !m.IsUnsettled("s1") {
		t.Fatal("session with pending approval should be unsettled")
	}
	m.RemoveApproval("s1", "ap1")
	if m.IsUnsettled("s1") {
		t.Fatal("session after approval settled should be settled")
	}
}

func TestResetTimelineHandlesEmptyAndUndoFlag(t *testing.T) {
	var events []Event
	var mu sync.Mutex
	m := NewManager(func(ev Event) {
		mu.Lock()
		events = append(events, ev)
		mu.Unlock()
	}, nil)

	m.SetModel("s1", "opus", nil)
	m.SetPermissionMode("s1", ModeAcceptEdits)
	m.MergeHistory("s1", []Item{{Kind: "user", ID: "u1", Text: "one"}})

	st := m.ResetTimeline("s1", nil, true)
	if len(st.Items) != 0 || !st.CanUndoRewind || st.Model != "opus" || st.PermissionMode != ModeAcceptEdits {
		t.Fatalf("reset empty = %+v", st)
	}

	m.SetCanUndoRewind("s1", false)
	if m.Snapshot("s1").CanUndoRewind {
		t.Fatal("CanUndoRewind should be false")
	}
}

func TestSideChatTimelineHelpers(t *testing.T) {
	var events []Event
	var mu sync.Mutex
	m := NewManager(func(ev Event) {
		mu.Lock()
		events = append(events, ev)
		mu.Unlock()
	}, nil)

	id, _ := m.AppendSideUser("s1", "what does foo do?")
	if id == "" {
		t.Fatal("expected user item id")
	}
	m.UpsertSideItem("s1", Item{Kind: "assistant", ID: "sa1", Text: "foo parses config"})
	m.AddSideApproval("s1", Approval{ID: "ap1", ToolName: "Edit", Title: "Edit foo.go"})
	m.SetSideWorking("s1", false)
	time.Sleep(60 * time.Millisecond)

	side := m.SideSnapshot("s1")
	if len(side.Items) != 2 || len(side.Approvals) != 1 || side.Working {
		t.Fatalf("side snapshot = %+v", side)
	}
	if len(m.Snapshot("s1").Items) != 0 {
		t.Fatalf("main timeline must stay untouched, got %+v", m.Snapshot("s1").Items)
	}
	if !m.RemoveSideApproval("s1", "ap1") {
		t.Fatal("RemoveSideApproval should return true")
	}
	if len(m.SideSnapshot("s1").Approvals) != 0 {
		t.Fatal("approval should be removed")
	}

	m.ClearSide("s1")
	if len(m.SideSnapshot("s1").Items) != 0 {
		t.Fatal("ClearSide should drop items")
	}
	mu.Lock()
	sawCleared := false
	for _, ev := range events {
		if ev.Type == "side-cleared" && ev.SessionID == "s1" {
			sawCleared = true
		}
	}
	mu.Unlock()
	if !sawCleared {
		t.Fatal("expected side-cleared event")
	}
}
