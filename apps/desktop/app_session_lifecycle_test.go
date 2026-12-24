package main

import (
	"testing"
	"time"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/sessionhandoff"
)

func testLifecycleApp(t *testing.T) *App {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	a.chat = chat.NewManager(nil, func(string, string, chat.Delivery) error { return nil })
	a.handoffs = control.NewHandoffStore(t.TempDir())
	return a
}

func TestArchiveListAndDelete(t *testing.T) {
	a := testLifecycleApp(t)
	id := "sess-1"
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{
			ID: id, Name: "Alpha", ProjectID: "p1", Cwd: t.TempDir(), CreatedAt: time.Now(),
			Kind: "agent", View: "chat", AdapterID: "claude", AgentCLI: "claude",
		}}
	})

	if err := a.ArchiveSession(id); err != nil {
		t.Fatal(err)
	}
	meta, ok := a.sessionMeta(id)
	if !ok || !meta.Archived {
		t.Fatal("expected archived meta")
	}
	listed := a.ListArchivedSessions()
	if len(listed) != 1 || listed[0].ID != id || listed[0].Name != "Alpha" {
		t.Fatalf("archived list: %+v", listed)
	}
	if err := a.DeleteArchivedSession(id); err != nil {
		t.Fatal(err)
	}
	if _, ok := a.sessionMeta(id); ok {
		t.Fatal("expected deleted")
	}
	if len(a.ListArchivedSessions()) != 0 {
		t.Fatal("expected empty archive")
	}
}

func TestDeliverHandoffRequiresBrief(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "a", Name: "A", Cwd: "/tmp"},
			{ID: "b", Name: "B", Cwd: "/tmp"},
		}
	})
	if _, err := a.DeliverHandoff("a", "b"); err == nil {
		t.Fatal("expected empty brief error")
	}
}

func TestDeliverHandoffCreatesBlob(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "a", Name: "A", Cwd: "/tmp", AdapterID: "agent"},
			{ID: "b", Name: "B", Cwd: "/tmp", AdapterID: "agent"},
		}
	})
	_ = a.chat.Send("a", "fix the flaky test")
	a.chat.AppendAssistant("a", "as1", "Looking into the flaky test.")

	hid, err := a.DeliverHandoff("a", "b")
	if err != nil {
		t.Fatal(err)
	}
	if hid == "" {
		t.Fatal("expected handoff id")
	}
	body, err := a.handoffs.Read("b", hid)
	if err != nil {
		t.Fatal(err)
	}
	if body == "" || !containsStr(body, "## User") {
		t.Fatalf("bad handoff body: %s", body)
	}
}

func TestReadToolPrompt(t *testing.T) {
	out := sessionhandoff.ReadToolPrompt("abc123", sessionhandoff.PromptNew)
	if out == "" || !containsStr(out, "read_handoff") || !containsStr(out, "abc123") {
		t.Fatalf("bad prompt: %s", out)
	}
}

func containsStr(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || indexOfStr(s, sub) >= 0)
}

func indexOfStr(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
