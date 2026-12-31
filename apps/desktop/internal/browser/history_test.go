package browser

import (
	"testing"
)

func TestHistoryDeletePersists(t *testing.T) {
	dir := t.TempDir()
	h := NewHistory(dir)
	h.RecordVisit("https://alpha.example", "Alpha")
	h.RecordVisit("https://beta.example", "Beta")
	h.RecordVisit("https://gamma.example", "Gamma")

	if len(h.List(0)) != 3 {
		t.Fatalf("expected 3 entries, got %d", len(h.List(0)))
	}
	if h.Delete("https://missing.example") {
		t.Fatal("expected false for missing url")
	}
	if !h.Delete("https://beta.example") {
		t.Fatal("expected true when deleting existing url")
	}

	got := h.List(0)
	if len(got) != 2 {
		t.Fatalf("expected 2 entries after delete, got %d", len(got))
	}
	for _, row := range got {
		if row.URL == "https://beta.example" {
			t.Fatalf("deleted url still present: %+v", got)
		}
	}

	// Reload from disk to verify immediate persistence.
	reloaded := NewHistory(dir)
	diskRows := reloaded.List(0)
	if len(diskRows) != 2 {
		t.Fatalf("expected 2 persisted entries on reload, got %d (%+v)", len(diskRows), diskRows)
	}
	for _, row := range diskRows {
		if row.URL == "https://beta.example" {
			t.Fatalf("deleted url reappeared after reload: %+v", diskRows)
		}
	}
}

func TestHistoryClearIsOnDiskAtOnce(t *testing.T) {
	dir := t.TempDir()
	h := NewHistory(dir)
	h.RecordVisit("https://alpha.example", "Alpha")
	h.Clear()
	if got := h.List(0); len(got) != 0 {
		t.Fatalf("still has %+v", got)
	}
	if got := NewHistory(dir).List(0); len(got) != 0 {
		t.Fatalf("still on disk: %+v", got)
	}
	h.RecordVisit("https://beta.example", "Beta")
	if got := h.List(0); len(got) != 1 {
		t.Fatalf("a visit after clearing gave %+v", got)
	}
}

func TestClearLogEmptiesOneOfTheTwo(t *testing.T) {
	m, _ := newTestManager(t)
	tab, err := m.Open("p1", "https://example.com", true)
	if err != nil {
		t.Fatal(err)
	}
	m.HandlePageMessage(tab.ID, false, `{"k":"console","level":"warn","text":"careful"}`)
	m.HandlePageMessage(tab.ID, false, `{"k":"net","id":"n1","method":"GET","url":"https://example.com/api","status":200,"type":"fetch"}`)

	if c, _ := m.Console(tab.ID, false); len(c) != 1 {
		t.Fatalf("expected 1 console entry, got %d", len(c))
	}
	if n, _ := m.Network(tab.ID, NetworkQuery{}); len(n) != 1 {
		t.Fatalf("expected 1 network entry, got %d", len(n))
	}

	m.ClearLog(tab.ID, "console")
	if c, _ := m.Console(tab.ID, false); len(c) != 0 {
		t.Fatalf("expected 0 console entries after clear, got %d", len(c))
	}
	if n, _ := m.Network(tab.ID, NetworkQuery{}); len(n) != 1 {
		t.Fatalf("the other log stays, got %d", len(n))
	}
	m.ClearLog(tab.ID, "network")
	if n, _ := m.Network(tab.ID, NetworkQuery{}); len(n) != 0 {
		t.Fatalf("expected 0 network entries after clear, got %d", len(n))
	}
}
