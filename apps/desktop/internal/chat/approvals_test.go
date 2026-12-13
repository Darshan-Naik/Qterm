package chat

import (
	"errors"
	"sync"
	"testing"
	"time"
)

func TestApprovalsLiveInState(t *testing.T) {
	var mu sync.Mutex
	var states []State
	m := NewManager(func(ev Event) {
		if ev.Type == "state" && ev.State != nil {
			mu.Lock()
			states = append(states, *ev.State)
			mu.Unlock()
		}
	}, nil)

	m.AddApproval("s1", Approval{ID: "a1", ToolName: "Bash", Title: "Run ls"})
	m.AddApproval("s1", Approval{ID: "a2", ToolName: "Edit", Title: "Edit file"})
	m.AddApproval("s1", Approval{ID: "a1", ToolName: "Bash", Title: "Run ls -la"})
	st := m.Snapshot("s1")
	if len(st.Approvals) != 2 || st.Approvals[0].Title != "Run ls -la" {
		t.Fatalf("approvals: %+v", st.Approvals)
	}
	if !m.RemoveApproval("s1", "a1") {
		t.Fatal("expected a1 removed")
	}
	if m.RemoveApproval("s1", "a1") {
		t.Fatal("a1 should already be gone")
	}
	st = m.Snapshot("s1")
	if len(st.Approvals) != 1 || st.Approvals[0].ID != "a2" {
		t.Fatalf("after remove: %+v", st.Approvals)
	}
	mu.Lock()
	n := len(states)
	last := states[n-1]
	mu.Unlock()
	if n != 4 || len(last.Approvals) != 1 {
		t.Fatalf("state events: %d, last %+v", n, last.Approvals)
	}
	m.Clear("s1")
	if got := m.Approvals("s1"); len(got) != 0 {
		t.Fatalf("cleared session kept approvals: %+v", got)
	}
}

func TestMergeHistoryGoesAheadOfLiveItems(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	m.SetProviderCheck(func(string) bool { return true })
	if err := m.Send("s1", "new question"); err != nil {
		t.Fatal(err)
	}
	st := m.MergeHistory("s1", []Item{
		{Kind: "user", ID: "h1", Text: "old question"},
		{Kind: "assistant", ID: "h2", Text: "old answer", Streaming: true},
		{Kind: "assistant", ID: "h2", Text: "dupe"},
	})
	if len(st.Items) != 3 {
		t.Fatalf("items: %+v", st.Items)
	}
	if st.Items[0].ID != "h1" || st.Items[1].ID != "h2" || st.Items[1].Streaming {
		t.Fatalf("history not first: %+v", st.Items)
	}
	if st.Items[2].Text != "new question" {
		t.Fatalf("live item lost: %+v", st.Items)
	}
	// Merging again keeps one copy of each.
	st = m.MergeHistory("s1", []Item{{Kind: "user", ID: "h1", Text: "old question"}})
	if len(st.Items) != 3 {
		t.Fatalf("duplicate merge: %+v", st.Items)
	}
}

func TestProviderBackedSendHasNoThinkingCard(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	m.SetProviderCheck(func(id string) bool { return id == "acp" })
	_ = m.Send("acp", "hi")
	_ = m.Send("pty", "hi")
	for _, it := range m.Snapshot("acp").Items {
		if it.Kind == "thinking" {
			t.Fatalf("provider session got a thinking card: %+v", it)
		}
	}
	found := false
	for _, it := range m.Snapshot("pty").Items {
		if it.Kind == "thinking" {
			found = true
		}
	}
	if !found {
		t.Fatal("hook-driven session should keep its thinking card")
	}
}

func TestFailedSendShowsOneCard(t *testing.T) {
	var mu sync.Mutex
	var errorEvents int
	m := NewManager(func(ev Event) {
		if ev.Type == "error" {
			mu.Lock()
			errorEvents++
			mu.Unlock()
		}
	}, func(string, string, Delivery) error { return errors.New("agent is not installed") })
	err := m.Send("s1", "hello")
	var de *DeliveryError
	if !errors.As(err, &de) {
		t.Fatalf("want DeliveryError, got %v", err)
	}
	st := m.Snapshot("s1")
	recovery, errs := 0, 0
	for _, it := range st.Items {
		switch it.Kind {
		case "recovery":
			recovery++
			if it.Text != "agent is not installed" {
				t.Fatalf("recovery text: %q", it.Text)
			}
		case "error":
			errs++
		}
	}
	mu.Lock()
	defer mu.Unlock()
	if recovery != 1 || errs != 0 || st.Error != "" || errorEvents != 0 {
		t.Fatalf("recovery=%d errors=%d banner=%q events=%d", recovery, errs, st.Error, errorEvents)
	}
}

func TestTurnObserverSeesEndWithReply(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	got := make(chan TurnEvent, 8)
	m.SetTurnObserver(func(ev TurnEvent) { got <- ev })
	_ = m.Send("s1", "do it")
	m.UpsertItem("s1", Item{Kind: "assistant", ID: "a1", Text: "Done: 3 files changed."})
	m.SetWorking("s1", false)
	m.SetWorking("s1", false) // no flip, no event

	want := []TurnEvent{
		{SessionID: "s1", Working: true},
		{SessionID: "s1", Working: false, Reply: "Done: 3 files changed."},
	}
	for _, w := range want {
		select {
		case ev := <-got:
			if ev != w {
				t.Fatalf("got %+v want %+v", ev, w)
			}
		case <-time.After(time.Second):
			t.Fatalf("missing %+v", w)
		}
	}
	select {
	case ev := <-got:
		t.Fatalf("unexpected %+v", ev)
	default:
	}
}
