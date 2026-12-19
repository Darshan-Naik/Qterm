package chat

import (
	"testing"
	"time"
)

func TestFailedServerCallIsLookedAtOnceAndKeepsItsFixes(t *testing.T) {
	m, _ := queueManager()
	seen := make(chan Item, 4)
	m.SetServerCallObserver(func(_ string, item Item) { seen <- item })
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Name: "mcp__gh__issues", Status: "running"})
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t2", Name: "Bash", Status: "error"})
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Name: "mcp__gh__issues", Status: "error"})
	select {
	case it := <-seen:
		if it.ID != "t1" {
			t.Fatalf("only the server call is looked at: %+v", it)
		}
	case <-time.After(time.Second):
		t.Fatal("the failed server call was not looked at")
	}
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Name: "mcp__gh__issues", Status: "error"})
	select {
	case it := <-seen:
		t.Fatalf("looked at twice: %+v", it)
	case <-time.After(50 * time.Millisecond):
	}
	fixes := []Fix{{Kind: "reconnect", Server: "gh"}}
	m.SetToolFixes("s1", "t1", fixes)
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Name: "mcp__gh__issues", Status: "error", Result: "again"})
	st := m.Snapshot("s1")
	for _, it := range st.Items {
		if it.ID == "t1" && (len(it.Fixes) != 1 || it.Result != "again") {
			t.Fatalf("fixes stay on a re-reported call: %+v", it)
		}
	}
}

func TestRemoveItemAndPrefixLookup(t *testing.T) {
	m, _ := queueManager()
	m.UpsertItem("s1", Item{Kind: "notice", ID: ServersNoticePrefix + "a", Text: "x"})
	m.UpsertItem("s1", Item{Kind: "notice", ID: "other", Text: "y"})
	ids := m.ItemIDsWithPrefix("s1", ServersNoticePrefix)
	if len(ids) != 1 {
		t.Fatalf("ids: %v", ids)
	}
	m.RemoveItem("s1", ids[0])
	if st := m.Snapshot("s1"); len(st.Items) != 1 || st.Items[0].ID != "other" {
		t.Fatalf("items: %+v", st.Items)
	}
}
