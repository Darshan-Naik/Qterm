package main

import (
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/activity"
	"qterm/internal/chat"
	"qterm/internal/config"
)

func TestShouldQuitIdleAllowsImmediateQuit(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()

	prompted := false
	a := &App{
		store: store,
		quitPrompter: func([]string, func(bool)) {
			prompted = true
		},
	}
	if !a.shouldQuit() {
		t.Fatal("expected idle app to quit immediately")
	}
	if prompted {
		t.Fatal("did not expect prompt when idle")
	}
}

func TestShouldQuitConfirmsWhenChatOrStatusWorking(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "s1", Name: "Builder", View: "chat", AdapterID: "claude"},
			{ID: "s2", Name: "Reviewer"},
		}
	})

	cm := chat.NewManager(func(chat.Event) {}, nil)
	cm.SetWorking("s1", true)

	var gotWorking []string
	var decide func(bool)
	a := &App{
		store: store,
		chat:  cm,
		quitPrompter: func(working []string, onDecision func(bool)) {
			gotWorking = working
			decide = onDecision
		},
	}

	trackActivity(a)
	a.activity.Touch("s1")
	a.activity.Apply("s2", activity.Event{Kind: activity.Prompt})

	if a.shouldQuit() {
		t.Fatal("expected shouldQuit to cancel immediate terminate while agents work")
	}
	if len(gotWorking) != 2 {
		t.Fatalf("working = %#v, want 2 sessions", gotWorking)
	}
	// Duplicate quit request while dialog is open must not re-open prompt or quit.
	if a.shouldQuit() {
		t.Fatal("expected shouldQuit to stay false while prompt is open")
	}

	// Cancel resets state so a later quit prompts again.
	decide(false)
	gotWorking = nil
	if a.shouldQuit() {
		t.Fatal("expected shouldQuit to prompt again after cancel")
	}
	if len(gotWorking) != 2 {
		t.Fatalf("working after retry = %#v, want 2", gotWorking)
	}

	// Confirm allows the subsequent quit through.
	decide(true)
	if !a.shouldQuit() {
		t.Fatal("expected shouldQuit to allow quit after confirmation")
	}
}

func TestShouldQuitRespectsDisabledSetting(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()

	a := trackActivity(&App{store: store})
	a.activity.Apply("s1", activity.Event{Kind: activity.Prompt})
	if err := a.SaveConfirmQuitWhileWorking(false); err != nil {
		t.Fatalf("SaveConfirmQuitWhileWorking: %v", err)
	}
	if !a.shouldQuit() {
		t.Fatal("expected quit to proceed without prompt when disabled")
	}
}

func TestFormatQuitConfirmCopy(t *testing.T) {
	title, msg := formatQuitConfirmCopy([]string{"Alpha"})
	if title != "An agent is still working" {
		t.Fatalf("title = %q", title)
	}
	if !strings.Contains(msg, "Alpha") || !strings.Contains(msg, "stops it mid-turn") {
		t.Fatalf("msg = %q", msg)
	}

	title, msg = formatQuitConfirmCopy([]string{"A", "B", "C", "D", "E", "F"})
	if title != "6 agents are still working" {
		t.Fatalf("title = %q", title)
	}
	if !strings.Contains(msg, "A, B, C, D, E, …") || !strings.Contains(msg, "stops them mid-turn") {
		t.Fatalf("msg = %q", msg)
	}
}

func TestShutdownRunsEvenAfterShuttingDownFlagSet(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	// Simulate ApplicationWillTerminate flipping shuttingDown before OnShutdown runs.
	a := &App{
		store:        store,
		shuttingDown: true,
	}
	a.shutdown()
	// Calling shutdown a second time must be a safe no-op.
	a.shutdown()
}
