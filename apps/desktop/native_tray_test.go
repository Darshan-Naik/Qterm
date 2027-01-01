//go:build !engine

package main

import (
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"qterm/internal/activity"
	"qterm/internal/chat"
	"qterm/internal/config"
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

func TestTrayGroupsSessionsByWhatTheyWant(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "s1", Name: "Asking"},
			{ID: "s2", Name: "Flagged"},
			{ID: "s3", Name: "Done"},
			{ID: "s4", Name: "Chat", View: "chat", AdapterID: "claude"},
			{ID: "s5", Name: "Terminal"},
			{ID: "s6", Name: "Resting"},
		}
	})
	a := &App{store: store, chat: chat.NewManager(nil, nil)}
	a.chat.SetWorking("s4", true)
	trackActivity(a)
	block(a, "s1")
	a.noteAttention("s2", "", "Build finished")
	finishTurn(a, "s3")
	a.activity.Touch("s4")
	a.activity.Apply("s5", activity.Event{Kind: activity.ToolStart, Tool: "Bash"})
	a.activity.Apply("s6", activity.Event{Kind: activity.SessionStart})

	got := a.resolvedTrayActivity()
	ids := func(rows []AgentActivityRow) string {
		var out []string
		for _, r := range rows {
			out = append(out, r.Name)
		}
		sort.Strings(out)
		return strings.Join(out, ",")
	}
	if ids(got.Input) != "Asking,Flagged" || ids(got.Done) != "Done" || ids(got.Running) != "Chat,Terminal" {
		t.Fatalf("got %+v", got)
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

func TestMenuLeavesOutWhatIsABotsOwn(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = append(cfg.Sessions, config.SessionMeta{ID: "w2", Name: "Second worker", View: "chat", AdapterID: "claude"})
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{ID: "j2", BotID: "b1", SessionID: "w2", Status: "running"})
	})
	for _, id := range []string{"s1", "bot-s1", "w1", "w2"} {
		a.chat.SetWorking(id, true)
	}
	a.approvalAdded("w2", chat.Approval{ID: "a1", Title: "Run make"})
	got := a.userActivity()
	if len(got.Running) != 1 || got.Running[0].SessionID != "s1" {
		t.Fatalf("running: %+v", got.Running)
	}
	if len(got.Input) != 1 || got.Input[0].SessionID != "w2" {
		t.Fatalf("a worker held at an approval is the user's to settle: %+v", got.Input)
	}
}
