package main

import (
	"encoding/json"
	"testing"

	"qterm/internal/activity"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
	"qterm/internal/procs"
	"qterm/internal/relaunch"
)

func TestShellsBusy(t *testing.T) {
	shell := procs.Proc{PID: 10, PPID: 1, Comm: "-zsh", Foreground: 10}
	cases := []struct {
		name string
		all  []procs.Proc
		want bool
	}{
		{"at its prompt", []procs.Proc{shell}, false},
		{"with the prompt's own helpers", []procs.Proc{shell,
			{PID: 11, PPID: 10, Comm: "/opt/gitstatusd-darwin-arm64"}, {PID: 12, PPID: 10, Comm: "zsh"}}, false},
		{"a command in front", []procs.Proc{{PID: 10, PPID: 1, Comm: "-zsh", Foreground: 11}, {PID: 11, PPID: 10, Comm: "vim"}}, true},
		{"one left running behind the prompt", []procs.Proc{shell, {PID: 11, PPID: 10, Comm: "node"}}, true},
		{"one started by a helper shell", []procs.Proc{shell, {PID: 11, PPID: 10, Comm: "sh"}, {PID: 12, PPID: 11, Comm: "make"}}, true},
		{"a shell that isn't listed", nil, true},
	}
	for _, tc := range cases {
		if got := shellsBusy([]int{10}, tc.all); got != tc.want {
			t.Errorf("%s: got %v", tc.name, got)
		}
	}
}

func TestWorkUnderWayHoldsARestartOff(t *testing.T) {
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s"}}
	})
	if a.workUnderWay() {
		t.Fatal("nothing is running")
	}
	a.activity.Apply("s", activity.Event{Kind: activity.Blocked})
	if !a.workUnderWay() {
		t.Fatal("a question not answered would be lost")
	}
	a.activity.Forget("s")
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t", Status: orchestrators.StatusActive}}
	})
	if !a.workUnderWay() {
		t.Fatal("a live orchestrator would be cut short")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Orchestrators[0].Status = orchestrators.StatusDone })
	if a.workUnderWay() {
		t.Fatal("an ended orchestrator holds nothing up")
	}
}

func TestUnsavedWorkHoldsARestartOff(t *testing.T) {
	a := &App{}
	a.SetUnsavedWork("main", true)
	a.SetUnsavedWork("prompt", true)
	a.SetUnsavedWork("main", false)
	if !a.someoneThere() {
		t.Fatal("the other window still holds something")
	}
	a.SetUnsavedWork("prompt", false)
	if a.someoneThere() {
		t.Fatal("nothing is held")
	}
}

func TestIdleInstallIsNotTriedTwice(t *testing.T) {
	a, _ := activityApp(t, func(cfg *config.AppConfig) { cfg.IdleUpdateTried = "99.1.0"; cfg.SkippedAppUpdate = "99.2.0" })
	for version, want := range map[string]bool{"99.0.0": true, "99.1.0": false, "99.2.0": false, "0.0.1": false} {
		if got := a.mayInstallUnasked(version); got != want {
			t.Errorf("%s: got %v", version, got)
		}
	}
	if err := a.SaveInstallUpdatesWhenIdle(false); err != nil {
		t.Fatal(err)
	}
	if a.InstallUpdatesWhenIdle() || a.mayInstallUnasked("99.0.0") {
		t.Fatal("switched off, yet allowed")
	}
}

func TestTabsAfterRestartAreGivenOnce(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	a.KeepTabsForRestart(`{"late":true}`) // nobody asked: ignored
	answer := make(chan json.RawMessage, 1)
	a.relaunchTabs = answer
	a.KeepTabsForRestart(`{"files":["a.go"]}`)
	a.relaunched = relaunch.Note{Window: relaunch.Behind, Tabs: <-answer}
	if got := a.TabsAfterRestart(); got != `{"files":["a.go"]}` {
		t.Fatalf("got %q", got)
	}
	if got := a.TabsAfterRestart(); got != "" {
		t.Fatalf("given twice: %q", got)
	}
}

func TestPutAwayBotsStayHidden(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	if !a.setBotPutAway("b", true) || a.setBotPutAway("b", true) {
		t.Fatal("wrong change report")
	}
	next := &App{store: a.store}
	next.loadBotPutAway()
	if !next.isBotPutAway("b") {
		t.Fatal("a new launch brought it back")
	}
	next.clearAllBotPutAway()
	if len(a.store.Get().PutAwayBots) != 0 {
		t.Fatal("still saved as hidden")
	}
}
