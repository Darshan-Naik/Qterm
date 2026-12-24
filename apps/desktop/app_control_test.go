package main

import (
	"slices"
	"strings"
	"testing"
	"time"

	"qterm/internal/automations"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
	"qterm/internal/osc133"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// newTestControl is the orchestrator harness with live shells: an agent session "me"
// in p1, another in p2, a bot, and the orchestrator's.
func newTestControl(t *testing.T) (*App, *controlHost, *map[string][]string) {
	t.Helper()
	a, h, delivered := newTestOrchestratorHarness(t)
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

func TestControlReachesEverySession(t *testing.T) {
	a, h, delivered := newTestControl(t)
	for _, tc := range []struct {
		tool, caller string
		args         map[string]any
	}{
		{"send_prompt", "me", map[string]any{"sessionId": "builder-s", "prompt": "hi"}},
		{"send_prompt", "bot-s", map[string]any{"sessionId": "other", "prompt": "hi"}},
		{"write_terminal", "builder-s", map[string]any{"terminalId": "other", "text": "hello"}},
		{"rename_session", "me", map[string]any{"sessionId": "bot-s", "name": "Eve"}},
	} {
		if _, err := control.RunTool(h, tc.tool, tc.caller, tc.args); err != nil {
			t.Fatalf("%s by %s: %v", tc.tool, tc.caller, err)
		}
	}
	if len((*delivered)["builder-s"]) != 1 || len((*delivered)["other"]) == 0 {
		t.Fatalf("delivered %v", *delivered)
	}
	if b := a.ListBots()[0]; b.Name != "Eve" {
		t.Fatalf("a bot and its conversation go by one name: %q", b.Name)
	}

	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "me", "prompt": "hi"}, "to yourself")
	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "other", "prompt": " "}, "Need a prompt")
	refusal(t, h, "interrupt_session", "me", map[string]any{"sessionId": "me"}, "interrupt yourself")
	refusal(t, h, "list_sessions", "me", map[string]any{"projectId": "nope"}, "No project")
	a.updateSeat("t1", "builder-s", func(m *config.OrchestratorMemberMeta) { m.State = orchestrators.MemberDismissed })
	refusal(t, h, "send_prompt", "me", map[string]any{"sessionId": "builder-s", "prompt": "hi"}, "released")
}

func TestCloseSessionKeepsWhatIsBuiltOnIt(t *testing.T) {
	a, h, _ := newTestControl(t)
	closing := func(id string) {
		t.Helper()
		if _, err := control.RunTool(h, "close_session", "me", map[string]any{"sessionId": id}); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	closing("other")
	if _, ok := a.sessionMeta("other"); ok {
		t.Fatal("still there")
	}
	closing("bot-s")
	closing("builder-s")
	closing("lead-s")
	for _, id := range []string{"bot-s", "builder-s", "lead-s"} {
		if _, ok := a.sessionMeta(id); !ok {
			t.Fatalf("%s lost its conversation", id)
		}
	}
	o := a.ListOrchestrators()[0]
	seat, _ := seatBySession(a.orchestratorSeats("t1"), "builder-s")
	if o.Status != orchestrators.StatusCancelled || seat.State != orchestrators.MemberDismissed {
		t.Fatalf("status %q seat %q", o.Status, seat.State)
	}
}

func TestBotAttachesOnlyWhatItStarted(t *testing.T) {
	a, h, _ := newTestControl(t)
	refusal(t, h, "attach_bot_job", "bot-s", map[string]any{"sessionId": "other"}, "you started")
	refusal(t, h, "attach_bot_job", "bot-s", map[string]any{"sessionId": "builder-s"}, "already has an owner")
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == "other" {
				cfg.Sessions[i].CreatedBy = createdByAgent
			}
		}
		cfg.Bots[0].FollowedSessionIDs = []string{"other"}
	})
	if _, err := control.RunTool(h, "attach_bot_job", "bot-s", map[string]any{"sessionId": "other"}); err != nil {
		t.Fatal(err)
	}
	job := a.BotJobForSession("other")
	if job == nil || job.BotID != "b1" || job.Title != "other" || len(a.ListBots()[0].FollowedSessionIDs) != 0 {
		t.Fatalf("job %+v", job)
	}
	if _, err := control.RunTool(h, "update_bot_job", "bot-s", map[string]any{"jobId": job.ID, "status": "done", "result": "ok"}); err != nil {
		t.Fatal(err)
	}
	if job = a.BotJobForSession("other"); job.Status != "done" || job.Result != "ok" || job.EndedAt == 0 {
		t.Fatalf("job %+v", job)
	}
	refusal(t, h, "update_bot_job", "bot-s", map[string]any{"jobId": job.ID, "status": "lost"}, "Status must be")
}

func TestControlTerminals(t *testing.T) {
	a, h, _ := newTestControl(t)
	out, err := control.RunTool(h, "create_terminal", "me", map[string]any{"command": "echo ready"})
	if err != nil {
		t.Fatal(err)
	}
	view := out.(map[string]any)
	id := view["id"].(string)
	if view["projectId"] != "p1" || view["name"] != "echo ready" || view["running"] != true || view["createdBy"] != "agent" {
		t.Fatalf("view %#v", view)
	}
	// Fed as its shell would report it.
	a.shells.Feed(id, []byte("\x1b]133;C\x07"))
	list, _ := control.RunTool(h, "list_terminals", "me", nil)
	rows := list.([]map[string]any)
	i := slices.IndexFunc(rows, func(r map[string]any) bool { return r["id"] == id })
	if i < 0 || rows[i]["commandRunning"] != true || rows[i]["agent"] != nil {
		t.Fatalf("terminals %#v", rows)
	}
	if !slices.ContainsFunc(rows, func(r map[string]any) bool { return r["id"] == "other" && r["agent"] == "claude" }) {
		t.Fatal("the panes agents run in are listed too")
	}
	a.shells.Feed(id, []byte("ready\r\n\x1b]133;D;3\x07"))
	got, err := control.RunTool(h, "read_terminal_output", "me", map[string]any{"terminalId": id})
	if m, _ := got.(map[string]any); err != nil || m["commandRunning"] != false || m["lastExitCode"] != 3 {
		t.Fatalf("read %#v %v", got, err)
	}
	if rows, _ := control.RunTool(h, "list_terminals", "me", map[string]any{"projectId": "p2"}); len(rows.([]map[string]any)) != 1 {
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

func TestOrchestratorsPausedAtLaunchResumeWhenSpokenTo(t *testing.T) {
	a, _, _ := newTestControl(t)
	a.startOrchestrators()
	if got := a.ListOrchestrators()[0]; got.Status != orchestrators.StatusPaused {
		t.Fatalf("status %q", got.Status)
	}
	a.noteOrchestratorUserMessage("builder-s", "carry on")
	if got := a.ListOrchestrators()[0]; got.Status != orchestrators.StatusActive {
		t.Fatalf("status %q", got.Status)
	}
	a.updateSeat("t1", "builder-s", func(m *config.OrchestratorMemberMeta) { m.State = orchestrators.MemberBlocked })
	a.noteMemberTurn("builder-s", true, false)
	seat, _ := seatBySession(a.orchestratorSeats("t1"), "builder-s")
	if seat.State != orchestrators.MemberActive {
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
