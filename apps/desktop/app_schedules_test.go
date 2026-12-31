package main

import (
	"context"
	"maps"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/project"
	"qterm/internal/schedules"
	"qterm/internal/sessionlaunch"
)

type stubAutoHost struct {
	block chan struct{}
}

func (s *stubAutoHost) IsBusy(string) bool                                { return false }
func (s *stubAutoHost) OpenSession(string) bool                           { return true }
func (s *stubAutoHost) IsBot(string) bool                                 { return false }
func (s *stubAutoHost) RetireSession(string)                              {}
func (s *stubAutoHost) StartSession(a schedules.Schedule) (string, error) { return "s-new", nil }
func (s *stubAutoHost) Deliver(string, string) error                      { return nil }
func (s *stubAutoHost) Interrupt(string) error                            { return nil }
func (s *stubAutoHost) Persist([]schedules.Schedule)                      {}
func (s *stubAutoHost) EmitChanged()                                      {}
func (s *stubAutoHost) ApplyChoices(string, schedules.ChatChoices)        {}
func (s *stubAutoHost) WaitTurn(ctx context.Context, _ string, _ time.Time, _ time.Duration) (string, error) {
	if s.block != nil {
		select {
		case <-s.block:
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	return "ok", nil
}

func TestSchedulesControlTools(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	host := &stubAutoHost{block: make(chan struct{})}
	a := &App{
		store:     store,
		schedules: schedules.NewService(nil, host),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "user-s", Name: "Work", ProjectID: "p1", Kind: sessionlaunch.KindAgent},
			{ID: "lead-s", Name: "Lead", ProjectID: "p1", Kind: sessionlaunch.KindAgent},
			{ID: "member-s", Name: "Builder", ProjectID: "p1", Kind: sessionlaunch.KindAgent},
		}
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t1", Title: "Ship", LeadSessionID: "lead-s"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "lead-s", Role: managed.LeadRoleName, State: "active"},
			{OrchestratorID: "t1", SessionID: "member-s", Role: "builder", State: "active"},
		}
	})
	ch := &controlHost{app: a}

	// Orchestrator member cannot create a "same" session schedule, must use "fresh".
	if _, err := control.RunTool(ch, "create_schedule", "member-s", map[string]any{
		"name": "Bad", "prompt": "Check", "everyMinutes": float64(30), "session": "same",
	}); err == nil {
		t.Fatal("expected refusal for team member scheduling own session")
	}

	// User creates a "same" session schedule -> bound to user-s.
	created, err := control.RunTool(ch, "create_schedule", "user-s", map[string]any{
		"name": "CI Poll", "prompt": "Check CI", "everyMinutes": float64(15), "session": "this",
	})
	if err != nil {
		t.Fatalf("create_schedule: %v", err)
	}
	cm := created.(map[string]any)
	autoID := cm["scheduleId"].(string)
	if cm["sessionId"] != "user-s" {
		t.Fatalf("expected sessionId=user-s, got %#v", cm["sessionId"])
	}

	// Calling run_schedule on own active session is refused.
	if _, err := control.RunTool(ch, "run_schedule", "user-s", map[string]any{"scheduleId": autoID}); err == nil {
		t.Fatal("expected refusal running schedule targeting caller's own session")
	}

	// Update expiry to never (0) and switch to fresh session so RunNow + Cancel work.
	updated, err := control.RunTool(ch, "update_schedule", "user-s", map[string]any{
		"scheduleId": autoID, "expiresInDays": float64(0), "session": "fresh",
	})
	if err != nil {
		t.Fatalf("update_schedule: %v", err)
	}
	if updated.(map[string]any)["expiresAt"] != nil {
		t.Fatalf("expected nil expiresAt, got %#v", updated.(map[string]any)["expiresAt"])
	}

	// Start manual run and cancel it via cancel_schedule_run.
	if _, err := control.RunTool(ch, "run_schedule", "user-s", map[string]any{"scheduleId": autoID}); err != nil {
		t.Fatalf("run_schedule: %v", err)
	}
	if _, err := control.RunTool(ch, "cancel_schedule_run", "user-s", map[string]any{"scheduleId": autoID}); err != nil {
		t.Fatalf("cancel_schedule_run: %v", err)
	}
}

func TestScheduleToolsRunOnceAndElsewhere(t *testing.T) {
	a, h, _ := newTestControl(t)
	a.schedules = schedules.NewService(nil, &scheduleHost{app: a})
	run := func(tool, caller string, args map[string]any) map[string]any {
		t.Helper()
		out, err := control.RunTool(h, tool, caller, args)
		if err != nil {
			t.Fatalf("%s by %s: %v", tool, caller, err)
		}
		return out.(map[string]any)
	}
	with := func(extra map[string]any) map[string]any {
		args := map[string]any{"name": "n", "prompt": "p"}
		maps.Copy(args, extra)
		return args
	}
	at := time.Now().Add(2 * time.Hour).Truncate(time.Minute)

	// Once, in the user's own time; it has no expiry to set.
	v := run("create_schedule", "me", with(map[string]any{"at": at.Format("2006-01-02T15:04")}))
	got, _ := a.schedules.Get(v["scheduleId"].(string))
	if got.Timing.Kind != schedules.KindOnce || got.NextRunAt != at.UnixMilli() || got.ExpiresAt != nil {
		t.Fatalf("once %+v", got)
	}
	if when := v["schedule"].(map[string]any); when["at"] != at.UTC().Format(time.RFC3339) {
		t.Fatalf("view %v", v)
	}
	refusal(t, h, "create_schedule", "me", with(nil), "Say when")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"at": "tomorrow"}), "ISO 8601")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"at": "2020-01-01T09:00"}), "already passed")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"cron": "0 9 * * *", "everyMinutes": 5.0}), "only one")

	// In another session, under its project and agent.
	every := map[string]any{"everyMinutes": 30.0}
	v = run("create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "other"}))
	if v["sessionId"] != "other" || v["projectId"] != "p2" || v["session"] != "same" {
		t.Fatalf("elsewhere %v", v)
	}
	refusal(t, h, "create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "bot-s"}), "ask_bot")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "gone"}), "No session")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "fresh", "adapterId": "nobody"}), "No agent")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "fresh", "agent": "nobody"}), "No agent")
	refusal(t, h, "create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "fresh", "projectId": "no-such-project"}), "No project")
	v = run("create_schedule", "me", with(map[string]any{"everyMinutes": 30.0, "session": "fresh", "agent": "codex"}))
	if sched, ok := a.schedules.Get(v["scheduleId"].(string)); !ok || sched.AdapterID != "codex" {
		t.Fatalf("fresh schedule with agent alias = %+v", sched)
	}

	// A bot belongs to no project: its own are filed under Home.
	if v = run("create_schedule", "bot-s", with(every)); v["projectId"] != project.HomeID || v["sessionId"] != "bot-s" {
		t.Fatalf("a bot's %v", v)
	}
}

func TestSchedulesAnswerToTheirFormerToolNames(t *testing.T) {
	a, h, _ := newTestControl(t)
	a.schedules = schedules.NewService(nil, &scheduleHost{app: a})
	out, err := control.RunTool(h, "automations_create", "me", map[string]any{"name": "n", "prompt": "p", "everyMinutes": 30.0})
	if err != nil {
		t.Fatal(err)
	}
	id := out.(map[string]any)["scheduleId"].(string)
	if _, err := control.RunTool(h, "automations_update", "me", map[string]any{"automationId": id, "enabled": false}); err != nil {
		t.Fatal(err)
	}
	if got, _ := a.schedules.Get(id); got.Enabled {
		t.Fatal("still on")
	}
	if _, err := control.RunTool(h, "automations_delete", "me", map[string]any{"automationId": id}); err != nil {
		t.Fatal(err)
	}
	c, _ := h.Caller("me")
	for _, tool := range control.ToolsForCaller(c, control.ToolOpts{}) {
		if strings.HasPrefix(tool.Name, "automations_") {
			t.Fatalf("%s is still listed", tool.Name)
		}
	}
}

func TestScheduleCreateAtHomeAndScheduleOfSelection(t *testing.T) {
	a := &App{
		schedules: schedules.NewService([]schedules.Schedule{
			{
				ID: "older-done", ProjectID: project.HomeID, Name: "Older", Prompt: "p",
				Runs: []schedules.Run{{ID: "r1", SessionID: "bot-s", StartedAt: 100, EndedAt: 200, Status: schedules.StatusCompleted}},
			},
			{
				ID: "newer-done", ProjectID: project.HomeID, Name: "Newer", Prompt: "p",
				Runs: []schedules.Run{{ID: "r2", SessionID: "bot-s", StartedAt: 300, EndedAt: 400, Status: schedules.StatusCompleted}},
			},
		}, &stubAutoHost{}),
	}

	// Empty projectId defaults to Home.
	created, err := a.CreateSchedule(schedules.Input{
		Name:   "Home check",
		Prompt: "Check status",
		Timing: schedules.Timing{Kind: schedules.KindInterval, EveryMinutes: 30},
	})
	if err != nil {
		t.Fatalf("CreateSchedule at Home: %v", err)
	}
	if created.ProjectID != project.HomeID {
		t.Fatalf("expected projectId=%q, got %q", project.HomeID, created.ProjectID)
	}

	// Among completed runs on the same session, pick the most recently started.
	sched, run, ok := a.scheduleOf("bot-s")
	if !ok || sched.ID != "newer-done" || run.ID != "r2" {
		t.Fatalf("expected newer-done/r2, got %q/%q (ok=%v)", sched.ID, run.ID, ok)
	}

	// An active run (EndedAt == 0) always wins over completed runs, even if earlier in the list.
	block := make(chan struct{})
	t.Cleanup(func() { close(block) })
	a.schedules = schedules.NewService([]schedules.Schedule{
		{
			ID: "newer-done", ProjectID: project.HomeID, Name: "Newer", Prompt: "p",
			Runs: []schedules.Run{{ID: "r2", SessionID: "bot-s", StartedAt: time.Now().Add(time.Hour).UnixMilli(), EndedAt: time.Now().Add(2 * time.Hour).UnixMilli(), Status: schedules.StatusCompleted}},
		},
		{
			ID: "active-run", ProjectID: project.HomeID, Name: "Active", Prompt: "p",
			Timing:      schedules.Timing{Kind: schedules.KindInterval, EveryMinutes: 30},
			SessionMode: schedules.SessionSame,
			SessionID:   "bot-s",
			Enabled:     true,
		},
	}, &stubAutoHost{block: block})
	if err := a.schedules.RunNow("active-run"); err != nil {
		t.Fatalf("RunNow: %v", err)
	}
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		if got, ok := a.schedules.Get("active-run"); ok && len(got.Runs) > 0 && got.Runs[0].SessionID == "bot-s" {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	sched, run, ok = a.scheduleOf("bot-s")
	if !ok || sched.ID != "active-run" || run.EndedAt != 0 {
		t.Fatalf("expected active-run with EndedAt=0, got %q/%q (ended=%d, ok=%v)", sched.ID, run.ID, run.EndedAt, ok)
	}
}

func TestArchivingAScheduleTakesItsSessionsAlong(t *testing.T) {
	a, _, _ := newTestControl(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = append(cfg.Sessions,
			config.SessionMeta{ID: "now", CreatedBy: createdBySchedule},
			config.SessionMeta{ID: "before", CreatedBy: createdBySchedule},
			config.SessionMeta{ID: "kept", CreatedBy: createdBySchedule, Pinned: true},
			config.SessionMeta{ID: "elsewhere", CreatedBy: createdBySchedule},
			config.SessionMeta{ID: "mine"},
		)
	})
	run := func(id string) schedules.Run {
		return schedules.Run{ID: "r-" + id, SessionID: id, Status: schedules.StatusCompleted, EndedAt: 1}
	}
	a.schedules = schedules.NewService([]schedules.Schedule{{
		ID: "s", Name: "Nightly", Prompt: "p", SessionID: "now", Enabled: true,
		Runs: []schedules.Run{run("now"), run("before"), run("kept"), run("mine")},
	}}, &stubAutoHost{})

	got, err := a.SetScheduleArchived("s", true)
	if err != nil || got.ArchivedAt == 0 || got.Enabled {
		t.Fatalf("archived as %+v, %v", got, err)
	}
	for id, want := range map[string]bool{"now": true, "before": true, "kept": false, "elsewhere": false, "mine": false} {
		if meta, _ := a.sessionMeta(id); meta.Archived != want {
			t.Errorf("%s archived = %v, want %v", id, meta.Archived, want)
		}
	}
	if _, err := a.SetScheduleArchived("s", false); err != nil {
		t.Fatal(err)
	}
	if meta, _ := a.sessionMeta("now"); !meta.Archived {
		t.Error("restoring the schedule brought its session back")
	}
}
