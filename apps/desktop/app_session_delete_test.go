package main

import (
	"os"
	"path/filepath"
	"sort"
	"testing"

	"qterm/internal/config"
)

func TestDeleteSessionsWithHistoryTakesSubSessionsAndRecords(t *testing.T) {
	a := testLifecycleApp(t)
	home, _ := os.UserHomeDir()
	transcript := filepath.Join(home, ".claude", "projects", "-x", "conv-1.jsonl")
	if err := os.MkdirAll(filepath.Dir(transcript), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(transcript, []byte("{}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "root", Name: "Root", Kind: "agent", AgentCLI: "claude", AgentSessionID: "conv-1", Archived: true},
			{ID: "other", Name: "Other"},
		}
	})
	removed, err := a.DeleteSessionsWithHistory([]string{"root"})
	if err != nil {
		t.Fatal(err)
	}
	if len(removed) != 1 || removed[0] != "root" {
		t.Fatalf("removed = %v", removed)
	}
	if _, err := os.Stat(transcript); !os.IsNotExist(err) {
		t.Fatal("transcript left behind")
	}
	if _, ok := a.sessionMeta("other"); !ok {
		t.Fatal("unrelated session removed")
	}
}

func TestSessionDeleteSetRefusesManagedAndSkipsManagedChildren(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "root"},
			{ID: "kid", ParentSessionID: "root"},
			{ID: "grandkid", ParentSessionID: "kid"},
			{ID: "worker", ParentSessionID: "root"},
			{ID: "archived-kid", ParentSessionID: "root", Archived: true},
		}
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Bot", SessionID: "bot-own"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: "worker"}}
	})
	set, err := a.sessionDeleteSet([]string{"root"})
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]string, 0, len(set))
	for _, m := range set {
		ids = append(ids, m.ID)
	}
	sort.Strings(ids)
	if want := []string{"grandkid", "kid", "root"}; len(ids) != 3 || ids[0] != want[0] || ids[1] != want[1] || ids[2] != want[2] {
		t.Fatalf("set = %v", ids)
	}
	if _, err := a.sessionDeleteSet([]string{"worker"}); err == nil {
		t.Fatal("expected refusal for a bot worker")
	}
}

func TestDeleteSessionsWithHistoryLiveTree(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "root", Kind: "agent", AgentCLI: "codex"},
			{ID: "kid", ParentSessionID: "root"},
		}
	})
	removed, err := a.DeleteSessionsWithHistory([]string{"root"})
	if err != nil {
		t.Fatal(err)
	}
	if len(removed) != 2 {
		t.Fatalf("removed = %v", removed)
	}
	if len(a.store.Get().Sessions) != 0 {
		t.Fatal("sessions left behind")
	}
}
