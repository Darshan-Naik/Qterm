package main

import (
	"testing"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/schedules"
	"qterm/internal/sessionlaunch"
)

func TestScheduleExecution(t *testing.T) {
	a, _, _ := newTestControl(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.DefaultAdapterID = "claude"
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == "me" {
				cfg.Sessions[i].Chat = &config.ChatChoices{PermissionMode: chat.ModeAcceptEdits, Model: "opus", Effort: "high"}
			}
		}
		cfg.Sessions = append(cfg.Sessions,
			config.SessionMeta{ID: "term", Name: "term", ProjectID: "p1", Kind: sessionlaunch.KindAgent, AdapterID: "codex"})
	})
	full := &schedules.ChatChoices{PermissionMode: chat.ModeFullAccess}
	same := func(id string, c *schedules.ChatChoices) schedules.Target {
		return schedules.Target{AdapterID: "codex", SessionMode: schedules.SessionSame, SessionID: id, Chat: c}
	}
	for _, c := range []struct {
		name string
		in   schedules.Target
		want schedules.Execution
	}{
		{"nothing picked", schedules.Target{}, schedules.Execution{AdapterID: "claude", Chat: true, PermissionMode: chat.ModeAsk}},
		{"its own agent and mode", schedules.Target{AdapterID: "codex", Chat: full}, schedules.Execution{AdapterID: "codex", Chat: true, PermissionMode: chat.ModeFullAccess}},
		// The session's own agent, whatever the schedule names.
		{"on in a session", same("me", nil), schedules.Execution{AdapterID: "claude", Chat: true, PermissionMode: chat.ModeAcceptEdits, Model: "opus", Effort: "high"}},
		{"the schedule's pick over the session's", same("me", &schedules.ChatChoices{PermissionMode: chat.ModePlan, Effort: "low"}), schedules.Execution{AdapterID: "claude", Chat: true, PermissionMode: chat.ModePlan, Model: "opus", Effort: "low"}},
		{"in a bot's chat", same("bot-s", nil), schedules.Execution{AdapterID: "claude", Chat: true, PermissionMode: chat.ModeAuto}},
		{"in a bot's chat, with full access", same("bot-s", full), schedules.Execution{AdapterID: "claude", Chat: true, PermissionMode: chat.ModeFullAccess}},
		{"in a terminal", same("term", full), schedules.Execution{AdapterID: "codex"}},
		{"its session is gone", same("gone", nil), schedules.Execution{AdapterID: "codex", Chat: true, PermissionMode: chat.ModeAsk}},
		// A fresh run's last session says nothing about the next.
		{"fresh each run", schedules.Target{AdapterID: "codex", SessionMode: schedules.SessionFresh, SessionID: "me"}, schedules.Execution{AdapterID: "codex", Chat: true, PermissionMode: chat.ModeAsk}},
	} {
		got := a.scheduleExecution(c.in)
		if got.AgentName == "" {
			t.Errorf("%s: no agent name", c.name)
		}
		got.AgentName, got.ModelLabel = "", ""
		if got != c.want {
			t.Errorf("%s: got %+v, want %+v", c.name, got, c.want)
		}
	}
}

func TestABotStartsInItsScheduledMode(t *testing.T) {
	a, _, _ := newTestControl(t)
	host := &stubAutoHost{block: make(chan struct{})}
	a.schedules = schedules.NewService(nil, host)
	item, err := a.schedules.Create(schedules.Input{
		ProjectID: "p1", Name: "n", Prompt: "p", Timing: schedules.Timing{Kind: schedules.KindInterval, EveryMinutes: 30},
		SessionMode: schedules.SessionSame, SessionID: "bot-s", Chat: &schedules.ChatChoices{PermissionMode: chat.ModeFullAccess},
	}, "")
	if err != nil {
		t.Fatal(err)
	}
	if got := a.unattendedMode("bot-s"); got != chat.ModeAuto {
		t.Fatalf("with no run under way: %s", got)
	}
	if err := a.schedules.RunNow(item.ID); err != nil {
		t.Fatal(err)
	}
	eventually(t, "its mode during the run", func() bool { return a.unattendedMode("bot-s") == chat.ModeFullAccess })
	close(host.block)
	eventually(t, "Auto again after it", func() bool { return a.unattendedMode("bot-s") == chat.ModeAuto })
}
