package main

import (
	"slices"
	"strings"
	"testing"
	"time"

	"qterm/internal/automations"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/osc133"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
	"qterm/internal/teams"
)

// newTestControl is the team harness with live shells: an agent session "me"
// in p1, another in p2, a bot, and the team's.
func newTestControl(t *testing.T) (*App, *controlHost, *map[string][]string) {
	t.Helper()
	a, h, delivered := newTestTeamHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	a.shells = osc133.NewTracker(nil)
	t.Cleanup(a.pty.CloseAll)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = append(cfg.Projects, config.ProjectMeta{ID: "p2", Name: "Web", Path: t.TempDir()})
		cfg.Sessions = append(cfg.Sessions,
			config.SessionMeta{ID: "me", Name: "me", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude", Cwd: cfg.Projects[0].Path},
			config.SessionMeta{ID: "other", Name: "other", ProjectID: "p2", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude"},
			config.SessionMeta{ID: "bot-s", Name: "Ada", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude", BotID: "b1"},
		)
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Ada", SessionID: "bot-s"}}
	})
	return a, h, delivered
}

func refusal(t *testing.T, h *controlHost, tool, caller string, args map[string]any, want string) {
	t.Helper()
	_, err := control.RunTool(h, tool, caller, args)
	if err == nil || !strings.Contains(err.Error(), want) {
		t.Fatalf("%s by %s: err %v, want %q", tool, caller, err, want)
	}
}

func TestControlRefusesWhatIsNotTheCallers(t *testing.T) {
	_, h, delivered := newTestControl(t)
	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "me", "prompt": "hi"}, "to yourself")
	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "other", "prompt": " "}, "Need a prompt")
	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "builder-s", "prompt": "hi"}, "managed by")
	refusal(t, h, "interrupt_session", "me", map[string]any{"sessionId": "me"}, "interrupt yourself")
	refusal(t, h, "rename_session", "bot-s", map[string]any{"name": "Eve"}, "not available")
	refusal(t, h, "rename_session", "me", map[string]any{"sessionId": "bot-s", "name": "Eve"}, "editing the bot")
	refusal(t, h, "list_sessions", "me", map[string]any{"projectId": "nope"}, "No project")
	refusal(t, h, "write_terminal", "me", map[string]any{"terminalId": "builder-s", "data": "x"}, "runs an agent")
	refusal(t, h, "write_terminal", "me", map[string]any{"terminalId": "other", "data": "x"}, "runs an agent")
	if len(*delivered) != 0 {
		t.Fatalf("something got through: %v", *delivered)
	}
}

func TestNotifyUserFromATeamMember(t *testing.T) {
	a, h, _ := newTestControl(t)
	out, err := control.RunTool(h, "notify_user", "builder-s", map[string]any{"message": "look"})
	if d := out.(control.Delivery); err != nil || !d.OK || d.Delivered || !strings.Contains(d.Reason, "team_report") {
		t.Fatalf("a member reports to its lead: %#v %v", out, err)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Teams[0].Status = teams.StatusDone })
	out, _ = control.RunTool(h, "notify_user", "builder-s", map[string]any{"message": "look"})
	if d := out.(control.Delivery); strings.Contains(d.Reason, "team_report") {
		t.Fatalf("a finished team has no lead to tell: %#v", d)
	}
}

func TestControlTerminals(t *testing.T) {
	a, h, _ := newTestControl(t)
	out, err := control.RunTool(h, "create_terminal", "me", map[string]any{"command": "echo ready"})
	if err != nil {
		t.Fatal(err)
	}
	view := out.(map[string]any)
	id := view["terminalId"].(string)
	if view["projectId"] != "p1" || view["name"] != "echo ready" || view["running"] != true || view["createdBy"] != "agent" {
		t.Fatalf("view %#v", view)
	}
	// Fed as its shell would report it.
	a.shells.Feed(id, []byte("\x1b]133;C\x07"))
	list, _ := control.RunTool(h, "list_terminals", "me", nil)
	if rows := list.([]map[string]any); len(rows) != 1 || rows[0]["commandRunning"] != true {
		t.Fatalf("terminals %#v", rows)
	}
	a.shells.Feed(id, []byte("ready\r\n\x1b]133;D;3\x07"))
	got, err := control.RunTool(h, "read_terminal_output", "me", map[string]any{"terminalId": id})
	if m, _ := got.(map[string]any); err != nil || m["commandRunning"] != false || m["lastExitCode"] != 3 {
		t.Fatalf("read %#v %v", got, err)
	}
	if rows, _ := control.RunTool(h, "list_terminals", "me", map[string]any{"projectId": "p2"}); len(rows.([]map[string]any)) != 0 {
		t.Fatal("another project's list")
	}
	if _, err := control.RunTool(h, "rename_terminal", "me", map[string]any{"terminalId": id, "name": "dev server"}); err != nil {
		t.Fatal(err)
	}
	sessions, _ := h.ListSessions("me", "")
	if slices.ContainsFunc(sessions, func(s control.SessionView) bool { return s.SessionID == id }) {
		t.Fatal("a shell is not an agent session")
	}
	if n := agentSessionsIn(a.store.Get(), "p1"); n != 0 {
		t.Fatalf("a shell counts against the agent limit: %d", n)
	}
	if _, err := control.RunTool(h, "close_terminal", "me", map[string]any{"terminalId": id}); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for _, alive := a.pty.Get(id); alive && time.Now().Before(deadline); _, alive = a.pty.Get(id) {
		time.Sleep(10 * time.Millisecond)
	}
	refusal(t, h, "write_terminal", "me", map[string]any{"terminalId": id, "data": "ls"}, "No terminal")
}

func TestTeamsPausedAtLaunchResumeWhenSpokenTo(t *testing.T) {
	a, _, _ := newTestControl(t)
	a.startTeams()
	if got := a.ListTeams()[0]; got.Status != teams.StatusPaused {
		t.Fatalf("status %q", got.Status)
	}
	a.noteTeamUserMessage("builder-s", "carry on")
	if got := a.ListTeams()[0]; got.Status != teams.StatusActive {
		t.Fatalf("status %q", got.Status)
	}
	a.updateSeat("t1", "builder-s", func(m *config.TeamMemberMeta) { m.State = teams.MemberBlocked })
	a.noteMemberTurn("builder-s", true, false)
	seat, _ := seatBySession(a.teamSeats("t1"), "builder-s")
	if seat.State != teams.MemberActive {
		t.Fatalf("seat %q", seat.State)
	}
}

func TestAutomationToolsPickTheirSession(t *testing.T) {
	a, h, _ := newTestControl(t)
	a.automations = automations.NewService(nil, &automationHost{app: a})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: "other", Status: "running"}}
	})
	every := map[string]any{"name": "n", "prompt": "p", "everyMinutes": 30.0}
	refusal(t, h, "automations_create", "builder-s", every, "run by someone else")
	refusal(t, h, "automations_create", "other", every, "run by someone else")
	out, err := control.RunTool(h, "automations_create", "me", every)
	if err != nil {
		t.Fatal(err)
	}
	v := out.(map[string]any)
	if v["sessionId"] != "me" || v["projectId"] != "p1" {
		t.Fatalf("view %#v", v)
	}
	got, ok := a.automations.Get(v["automationId"].(string))
	if !ok || got.AdapterID != "claude" {
		t.Fatalf("runs the caller's agent: %#v", got)
	}
	refusal(t, h, "automations_update", "me", map[string]any{"automationId": got.ID, "session": "both"}, `"this" or "fresh"`)
	if _, err := control.RunTool(h, "automations_update", "me", map[string]any{"automationId": got.ID, "session": "fresh"}); err != nil {
		t.Fatal(err)
	}
	if got, _ = a.automations.Get(got.ID); got.SessionID != "" || got.SessionMode != automations.SessionFresh {
		t.Fatalf("still tied to a session: %#v", got)
	}
	refusal(t, h, "reopen_session", "me", map[string]any{"conversationId": "nope"}, "No conversation")
	refusal(t, h, "spawn_session", "me", map[string]any{"extraArgs": "--model x"}, "takes no flags")
}
