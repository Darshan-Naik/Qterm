package main

import (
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
	}
}

func TestBackgroundCommandShowsThroughLaterTurns(t *testing.T) {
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
