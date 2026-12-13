package main

import (
	"path/filepath"
	"testing"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
)

func TestTraySummaryAndBadgeLabel(t *testing.T) {
	empty := AgentActivity{}
	if got := traySummary(empty); got != "" {
		t.Fatalf("empty summary = %q, want empty", got)
	}
	if got := trayBadgeLabel(empty); got != "" {
		t.Fatalf("empty badge = %q, want empty", got)
	}

	act := AgentActivity{
		Input:   []AgentActivityRow{{SessionID: "s1", Name: "Auth"}},
		Done:    []AgentActivityRow{{SessionID: "s2", Name: "Tests"}, {SessionID: "s3", Name: "Lint"}},
		Running: []AgentActivityRow{{SessionID: "s4", Name: "Build"}},
	}
	if got := traySummary(act); got != "1 waiting on you · 2 done · 1 running" {
		t.Fatalf("summary = %q", got)
	}
	if got := trayBadgeLabel(act); got != " 1" {
		t.Fatalf("badge = %q, want ' 1'", got)
	}

	runningOnly := AgentActivity{
		Running: []AgentActivityRow{{SessionID: "s4", Name: "Build"}},
	}
	if got := traySummary(runningOnly); got != "1 running" {
		t.Fatalf("runningOnly summary = %q", got)
	}
	if got := trayBadgeLabel(runningOnly); got != "" {
		t.Fatalf("runningOnly badge = %q, want empty", got)
	}
}

func TestResolvedTrayActivityMergesGoAndFrontendState(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "s1", Name: "Frontend Input"},
			{ID: "s2", Name: "Go Waiting"},
			{ID: "s3", Name: "Done Session"},
			{ID: "s4", Name: "Chat Busy"},
			{ID: "s5", Name: "Status Running"},
		}
	})

	cm := chat.NewManager(func(chat.Event) {}, nil)
	cm.SetWorking("s4", true)

	st := control.NewStatus(func(string) bool { return true })
	st.Observe("s5", "start", "tool_use")

	a := &App{
		store:   store,
		chat:    cm,
		status:  st,
		waiting: map[string]struct{}{"s2": {}},
	}
	a.SetAgentActivity(AgentActivity{
		Input: []AgentActivityRow{{SessionID: "s1", Name: "Frontend Input", Project: "api"}},
		Done: []AgentActivityRow{
			{SessionID: "s3", Name: "Done Session", Project: "web"},
			// s4 is working in Go chat, so Go busy state should supersede stale done.
			{SessionID: "s4", Name: "Chat Busy", Project: "api"},
		},
	})

	got := a.resolvedTrayActivity()
	if len(got.Input) != 2 {
		t.Fatalf("input = %#v, want 2 (s1 + s2)", got.Input)
	}
	if got.Input[0].SessionID != "s1" || got.Input[1].SessionID != "s2" {
		t.Fatalf("input ids = %q, %q", got.Input[0].SessionID, got.Input[1].SessionID)
	}
	if len(got.Done) != 1 || got.Done[0].SessionID != "s3" {
		t.Fatalf("done = %#v, want only s3", got.Done)
	}
	if len(got.Running) != 2 {
		t.Fatalf("running = %#v, want 2 (s4 + s5)", got.Running)
	}
}

func TestFormatTrayRowLabel(t *testing.T) {
	if got := formatTrayRowLabel(AgentActivityRow{Name: "API", Project: "backend"}); got != "API · backend" {
		t.Fatalf("got %q", got)
	}
	if got := formatTrayRowLabel(AgentActivityRow{Name: "Scratch"}); got != "Scratch" {
		t.Fatalf("got %q", got)
	}
	if got := formatTrayRowLabel(AgentActivityRow{}); got != "Session" {
		t.Fatalf("got %q", got)
	}
}

func TestSaveMenuBarIconPersistsSetting(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()

	a := &App{store: store}
	if !config.MenuBarIconEnabled(store.Get()) {
		t.Fatal("menuBarIcon should default to true")
	}
	if err := a.SaveMenuBarIcon(false); err != nil {
		t.Fatalf("SaveMenuBarIcon(false): %v", err)
	}
	if config.MenuBarIconEnabled(store.Get()) {
		t.Fatal("menuBarIcon should be false after save")
	}
}
