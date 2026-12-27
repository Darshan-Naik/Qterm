package main

import (
	"testing"

	"qterm/internal/activity"
	"qterm/internal/appmode"
	"qterm/internal/config"
)

func TestNoteLaunchVersionAnnouncesUpgrade(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	prev := appmode.AppVersion
	t.Cleanup(func() { appmode.AppVersion = prev })
	appmode.AppVersion = "1.7.0"

	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	if err := store.Update(func(cfg *config.AppConfig) {
		cfg.LastLaunchedAppVersion = "1.6.1"
	}); err != nil {
		t.Fatal(err)
	}
	a := &App{store: store}
	a.noteLaunchVersion()
	if !a.consumeAppUpdated() {
		t.Fatal("an upgrade went unsaid")
	}
	if store.Get().PendingUpdateFrom != "" {
		t.Fatal("consume should clear pending")
	}
	if store.Get().LastLaunchedAppVersion != "1.7.0" {
		t.Fatalf("last launched = %q", store.Get().LastLaunchedAppVersion)
	}
	if a.consumeAppUpdated() {
		t.Fatal("said twice")
	}
}

func TestNoteLaunchVersionFirstRunSilent(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	prev := appmode.AppVersion
	t.Cleanup(func() { appmode.AppVersion = prev })
	appmode.AppVersion = "1.7.0"

	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	a.noteLaunchVersion()
	if a.consumeAppUpdated() {
		t.Fatal("first launch should be silent")
	}
	if store.Get().LastLaunchedAppVersion != "1.7.0" {
		t.Fatalf("last launched = %q", store.Get().LastLaunchedAppVersion)
	}
}

func TestConsumePluginRefreshOnce(t *testing.T) {
	a := &App{}
	a.notePluginRefresh([]string{"Claude Code", "Codex"})
	got := a.ConsumePluginRefresh()
	if len(got) != 2 || got[0] != "Claude Code" || got[1] != "Codex" {
		t.Fatalf("%v", got)
	}
	if second := a.ConsumePluginRefresh(); len(second) != 0 {
		t.Fatalf("second consume = %v", second)
	}
	a.notePluginRefresh(nil)
	if extra := a.ConsumePluginRefresh(); len(extra) != 0 {
		t.Fatalf("nil note = %v", extra)
	}
}

func TestRestartAsksOnlyWhenAnAgentIsAtWork(t *testing.T) {
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Name: "Builder"}}
	})
	asked, answer := 0, false
	a.quitPrompter = func(_ []string, decide func(bool)) { asked++; decide(answer) }

	// Resting, with something of its own left running in the background.
	a.activity.Touch("s")
	if !a.confirmRestart() || asked != 0 {
		t.Fatalf("asked %d times about an agent at rest", asked)
	}
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	if a.confirmRestart() || asked != 1 {
		t.Fatalf("went ahead on a no, asked %d", asked)
	}
	answer = true
	if !a.confirmRestart() || asked != 2 {
		t.Fatalf("stayed on a yes, asked %d", asked)
	}
	if err := a.SaveConfirmQuitWhileWorking(false); err != nil {
		t.Fatal(err)
	}
	if !a.confirmRestart() || asked != 2 {
		t.Fatal("asked with the question switched off")
	}
}
