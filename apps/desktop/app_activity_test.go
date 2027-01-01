package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// trackActivity gives a test app its tracker, with every terminal up.
func trackActivity(a *App) *App {
	a.activity = activity.New(activity.Sources{
		TerminalUp: func(string) bool { return true },
		Chat:       a.chatActivity,
	})
	a.activity.Subscribe(a.onActivityChange)
	return a
}

func block(a *App, id string) {
	a.activity.Apply(id, activity.Event{Kind: activity.Blocked})
}

func finishTurn(a *App, id string) {
	a.activity.Apply(id, activity.Event{Kind: activity.Prompt})
	a.activity.Apply(id, activity.Event{Kind: activity.TurnEnd})
}

func activityApp(t *testing.T, edit func(cfg *config.AppConfig)) (*App, *badgePoster) {
	t.Helper()
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	t.Cleanup(store.Close)
	_ = store.Update(edit)
	p := &badgePoster{}
	a := &App{store: store, poster: p, chat: chat.NewManager(nil, nil)}
	a.chat.SetTurnObserver(a.onChatTurn)
	return trackActivity(a), p
}

func TestOrchestratorMembersReportToTheirLeadNotTheUser(t *testing.T) {
	needsAScreen(t)
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t", LeadSessionID: "lead", Status: "active"}, {ID: "old", LeadSessionID: "past", Status: "done"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{{OrchestratorID: "t", SessionID: "member", Role: "builder"}}
	})
	finishTurn(a, "member")
	block(a, "member")
	finishTurn(a, "lead")
	if len(p.posted) != 0 {
		t.Fatalf("a live orchestrator's routine reached the user: %+v", p.posted)
	}
	block(a, "lead")
	finishTurn(a, "past")
	if len(p.posted) != 2 {
		t.Fatalf("the lead's question and an ended orchestrator's session should: %+v", p.posted)
	}
}

func TestStoppedChatTurnIsNotAnnounced(t *testing.T) {
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", View: "chat", AdapterID: "claude"}}
	})
	a.chat.SetWorking("s", true)
	if !a.activity.State("s").Working {
		t.Fatal("should be working")
	}
	a.chat.NoteStopping("s")
	a.chat.SetWorking("s", false)
	if s := a.activity.State("s"); s.Unread || s.Working || len(p.posted) != 0 {
		t.Fatalf("got %+v, posted %+v", s, p.posted)
	}
}

func TestStopKeyEndsATerminalTurn(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	a.noteStopKey("s", []byte("x"))
	a.noteStopKey("s", []byte("\x1b[A")) // an arrow key
	if !a.activity.State("s").Working {
		t.Fatal("typing stopped it")
	}
	a.noteStopKey("s", []byte{0x1b})
	if a.activity.State("s").Working {
		t.Fatal("still working after Escape")
	}
}

func TestAgentThatDiedIsNotWorking(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	a.noteCommandFinished("s")
	if s := a.activity.State("s"); s.Working || s.AgentUp {
		t.Fatalf("got %+v", s)
	}
	// A plain command that asked to be noticed stays noticed.
	a.noteAttention("shell", "", "Build finished")
	a.noteCommandFinished("shell")
	if !a.activity.State("shell").Flagged {
		t.Fatal("the shell's notification was dropped")
	}
}

// hook feeds one agent hook the way the bridge does.
func hook(a *App, event string, raw map[string]any) {
	for _, in := range core.ParseHook(core.ParseInput{Source: "claude", Event: event, SessionID: "s", Raw: raw}) {
		a.noteAgentEvent(in)
		a.observeHarnessIntent(in.Type, "s", in.Payload)
	}
}

func TestBackgroundCommandShowsThroughLaterTurns(t *testing.T) {
	needsAScreen(t)
	a, p := activityApp(t, func(*config.AppConfig) {})
	left := func(n int) map[string]any {
		tasks := make([]any, n)
		for i := range tasks {
			tasks[i] = map[string]any{"type": "shell"}
		}
		return map[string]any{"background_tasks": tasks}
	}
	hook(a, "UserPromptSubmit", nil)
	hook(a, "PreToolUse", map[string]any{
		"tool_name": "Bash", "tool_use_id": "1", "tool_input": map[string]any{"run_in_background": true},
	})
	hook(a, "PostToolUse", map[string]any{"tool_name": "Bash", "tool_use_id": "1"})
	hook(a, "Stop", left(1))
	if s := a.activity.State("s"); s.Commands != 1 || s.Unread || !s.AtWork() || len(p.posted) != 0 {
		t.Fatalf("waiting on its command: %+v, posted %d", s, len(p.posted))
	}
	hook(a, "UserPromptSubmit", nil)
	hook(a, "Stop", left(1))
	if s := a.activity.State("s"); s.Commands != 1 || !s.Unread || !s.AtWork() || len(p.posted) != 1 {
		t.Fatalf("a later turn: %+v, posted %d", s, len(p.posted))
	}
	hook(a, "UserPromptSubmit", nil)
	hook(a, "Stop", left(0))
	if s := a.activity.State("s"); s.Commands != 0 || s.AtWork() {
		t.Fatalf("it ended: %+v", s)
	}
}

// A terminal's agent stopped on a permission prompt is mid-turn: a run that
// waits on it isn't done, and neither is one the user then stops left waiting.
func TestQuestionInATerminalDoesNotEndTheTurn(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // no hooks that report stops
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Name: "Fix", AdapterID: "claude"}}
	})
	step := func(kind activity.Kind, state string) {
		a.activity.Apply("s", activity.Event{Kind: kind})
		a.observeHarnessIntent("animate", "s", map[string]any{"state": state})
	}
	ended := func() bool {
		a.turnMu.Lock()
		defer a.turnMu.Unlock()
		return !a.turnEnds["s"].at.IsZero()
	}
	step(activity.Prompt, "thinking")
	step(activity.Blocked, "action_required")
	if ended() || !a.chat.Snapshot("s").Working {
		t.Fatal("a question ended the turn")
	}
	step(activity.ToolEnd, "thinking")
	step(activity.TurnEnd, "task_complete")
	if !ended() {
		t.Fatal("the turn's own end was missed")
	}

	since := time.Now()
	step(activity.Prompt, "thinking")
	step(activity.Blocked, "action_required")
	a.noteStopKey("s", []byte{0x1b})
	if _, err := a.waitTurnEnd("s", since, time.Second); err != nil {
		t.Fatalf("a turn stopped at its question never ended: %v", err)
	}
}

func TestAFinishedTurnNobodyReadIsRemindedOfOnceQuietly(t *testing.T) {
	needsAScreen(t)
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Name: "Builder", AgentCLI: "claude"}}
	})
	idle := map[string]any{"notification_type": "idle_prompt"}
	hook(a, "UserPromptSubmit", nil)
	hook(a, "Stop", nil)
	hook(a, "Notification", idle)
	if len(p.posted) != 2 {
		t.Fatalf("posted %+v", p.posted)
	}
	done, reminder := p.posted[0], p.posted[1]
	if done.Silent || !reminder.Silent || reminder.ID != done.ID || reminder.Title != "Builder finished, unread" {
		t.Fatalf("done %+v, reminder %+v", done, reminder)
	}
	// Looked at since: nothing to remind of.
	hook(a, "UserPromptSubmit", nil)
	hook(a, "Stop", nil)
	a.SeenSession("s")
	hook(a, "Notification", idle)
	if len(p.posted) != 3 {
		t.Fatalf("reminded of a turn already read: %+v", p.posted[3:])
	}
}

func TestABlockedAgentSaysWhy(t *testing.T) {
	needsAScreen(t)
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Name: "Builder", AgentCLI: "claude"}}
	})
	hook(a, "UserPromptSubmit", nil)
	hook(a, "PermissionRequest", map[string]any{"tool_name": "Bash"})
	hook(a, "Notification", map[string]any{"notification_type": "permission_prompt"})
	if len(p.posted) != 1 || p.posted[0].Title != "Builder needs your approval" || p.posted[0].Body == "" {
		t.Fatalf("posted %+v", p.posted)
	}
}

func TestStopKeyIsLeftToAnAgentThatReportsItsStops(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, ".claude", "plugins", "qterm", "hooks")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "hooks.json"), []byte(`{"hooks":{"Interrupt":[]}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", AgentCLI: "claude"}}
	})
	since := time.Now()
	hook(a, "UserPromptSubmit", nil)
	a.noteStopKey("s", []byte{0x1b})
	if !a.activity.State("s").Working {
		t.Fatal("Escape may only have closed a menu")
	}
	hook(a, "Interrupt", nil)
	if s := a.activity.State("s"); s.Working || s.Unread {
		t.Fatalf("stopped: %+v", s)
	}
	// A scheduled run that waits on this turn has to hear of it.
	if _, err := a.waitTurnEnd("s", since, time.Second); err != nil {
		t.Fatalf("a stopped turn never ended: %v", err)
	}
}

func TestAPromptTypedTooEarlyIsSentAgain(t *testing.T) {
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", AgentCLI: "claude"}}
	})
	const each = 20 * time.Millisecond
	pressed := 0
	// Nothing heard from it: it may be asking something.
	a.confirmPrompt("s", each, func() { pressed++ })
	if pressed != 0 {
		t.Fatal("answered an agent that never said it was up")
	}
	hook(a, "SessionStart", nil)
	a.confirmPrompt("s", each, func() {
		if pressed++; pressed == 2 {
			hook(a, "UserPromptSubmit", nil)
		}
	})
	if pressed != 2 {
		t.Fatalf("pressed %d times", pressed)
	}
	a.confirmPrompt("s", each, func() { t.Fatal("it is working") })
}

func TestTrustQuestions(t *testing.T) {
	for text, want := range map[string]bool{
		" Trust this folder?\n\n /tmp/x\n":                    true,
		"Do you trust the files in this folder?":              true,
		"Do you trust the contents of this directory? 1. Yes": true,
		"Claude Code v2.1.358\n> count to three":              false,
		"I trust you.\nThe folder is ready.":                  false,
	} {
		if got := trustQuestion.MatchString(text); got != want {
			t.Errorf("%q: %v", text, got)
		}
	}
}
