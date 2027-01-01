package main

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
	ptymgr "qterm/internal/pty"
)

// answerNext answers the next thing asked in a session's chat, and passes on
// what it was.
func answerNext(t *testing.T, a *App, sessionID, decision string) <-chan chat.Approval {
	t.Helper()
	asked := make(chan chat.Approval, 1)
	go func() {
		for range 200 {
			if waiting := a.chat.Approvals(sessionID); len(waiting) > 0 {
				asked <- waiting[0]
				_ = a.ChatRespondApproval(sessionID, waiting[0].ID, chat.ApprovalResponse{Decision: decision})
				return
			}
			time.Sleep(10 * time.Millisecond)
		}
		close(asked)
	}()
	return asked
}

func run(t *testing.T, h *controlHost, tool, caller string, args map[string]any) map[string]any {
	t.Helper()
	got, err := control.RunTool(h, tool, caller, args)
	if err != nil {
		t.Fatalf("%s: %v", tool, err)
	}
	out, _ := got.(map[string]any)
	return out
}

func TestAnAgentManagesProjects(t *testing.T) {
	a, h, _ := newTestControl(t)
	dir := realPath(t.TempDir())
	made := run(t, h, "add_project", "me", map[string]any{"path": dir, "name": "Fresh"})
	if made["added"] != true || made["name"] != "Fresh" {
		t.Fatalf("added %v", made)
	}
	if again := run(t, h, "add_project", "me", map[string]any{"path": dir}); again["added"] != false || again["projectId"] != made["projectId"] {
		t.Fatalf("added twice: %v", again)
	}
	id := made["projectId"]
	if got := run(t, h, "update_project", "me", map[string]any{"projectId": id, "name": "Newer", "color": "#4ADE80"}); got["name"] != "Newer" || got["color"] != "#4ade80" {
		t.Fatalf("updated %v", got)
	}
	refusal(t, h, "add_project", "me", map[string]any{"path": "~"}, "Home")
	refusal(t, h, "add_project", "me", map[string]any{"path": a.store.DataDir()}, "own folder")
	refusal(t, h, "update_project", "me", map[string]any{"projectId": id}, "name or a color")
	refusal(t, h, "update_project", "me", map[string]any{"projectId": id, "color": "red"}, "Pick one of")
	refusal(t, h, "remove_project", "me", map[string]any{"projectId": "p1"}, "running in that project")
	refusal(t, h, "remove_project", "me", map[string]any{"projectId": "home"}, "Home")

	asked := answerNext(t, a, "me", "deny")
	refusal(t, h, "remove_project", "me", map[string]any{"projectId": "p2"}, "said no")
	if ask := <-asked; ask.Title != "Remove project “Web”" || !strings.HasPrefix(ask.Reason, "1 session goes") || ask.CanAlwaysAllow {
		t.Fatalf("asked %+v", ask)
	}
	answerNext(t, a, "me", "allow")
	run(t, h, "remove_project", "me", map[string]any{"projectId": "p2"})
	if _, ok := a.projects.Get("p2"); ok {
		t.Fatal("the project is still there")
	}
}

func TestAnAgentPutsSessionsAway(t *testing.T) {
	a, h, _ := newTestControl(t)
	refusal(t, h, "archive_session", "me", map[string]any{"sessionId": "me"}, "yourself")
	refusal(t, h, "archive_session", "me", map[string]any{"sessionId": "bot-s"}, "is a bot")
	refusal(t, h, "archive_session", "me", map[string]any{"sessionId": "builder-s"}, "manage_orchestrator")
	refusal(t, h, "pin_session", "me", map[string]any{"sessionId": "bot-s"}, "not pinned")
	run(t, h, "archive_session", "me", map[string]any{"sessionId": "other"})
	if meta, _ := a.sessionMeta("other"); !meta.Archived {
		t.Fatal("not archived")
	}
	refusal(t, h, "archive_session", "me", map[string]any{"sessionId": "other"}, "already")

	// Pinning and unpinning an open session (defaults to caller).
	refusal(t, h, "pin_session", "me", map[string]any{"sessionId": "other"}, "not open")
	if _, err := a.pty.Create(ptymgr.CreateOpts{ID: "me", Name: "me", ProjectID: "p1", Cwd: t.TempDir()}); err != nil {
		t.Fatal(err)
	}
	if got := run(t, h, "pin_session", "me", nil); got["sessionId"] != "me" || got["pinned"] != true {
		t.Fatalf("pinned %v", got)
	}
	if meta, _ := a.sessionMeta("me"); !meta.Pinned {
		t.Fatal("me not pinned")
	}
	if got := run(t, h, "pin_session", "me", map[string]any{"pinned": false}); got["pinned"] != false {
		t.Fatalf("unpinned %v", got)
	}
	if meta, _ := a.sessionMeta("me"); meta.Pinned {
		t.Fatal("me still pinned")
	}
}

func TestFormerProjectAndThemeToolsStillWork(t *testing.T) {
	a, h, _ := newTestControl(t)
	dir := realPath(t.TempDir())
	made := run(t, h, "create_project", "me", map[string]any{"path": dir, "name": "Legacy"})
	id := made["projectId"]
	if got := run(t, h, "rename_project", "me", map[string]any{"id": id, "name": "Renamed"}); got["name"] != "Renamed" {
		t.Fatalf("rename_project %v", got)
	}
	// delete_project routes through remove_project, so it asks the user.
	answerNext(t, a, "me", "deny")
	refusal(t, h, "delete_project", "me", map[string]any{"id": id}, "said no")
	if _, ok := a.projects.Get(id.(string)); !ok {
		t.Fatal("denied delete_project removed the project")
	}
	answerNext(t, a, "me", "allow")
	run(t, h, "delete_project", "me", map[string]any{"id": id})
	if _, ok := a.projects.Get(id.(string)); ok {
		t.Fatal("project still there after delete_project")
	}
	if _, err := control.RunTool(h, "get_theme", "me", nil); err != nil {
		t.Fatalf("get_theme: %v", err)
	}
	if got := run(t, h, "set_theme", "me", map[string]any{"theme": "light"}); got["changed"].(map[string]any)["theme"] != "light" {
		t.Fatalf("set_theme %v", got)
	}
}

func TestAnAgentManagesOrchestrators(t *testing.T) {
	a, h, _ := newTestControl(t)
	do := func(action string) map[string]any {
		return run(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "t1", "action": action})
	}
	refusal(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "t1", "action": "resume"}, "not paused")
	refusal(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "t1", "action": "stop"}, "pause resume")
	refusal(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "nope", "action": "pause"}, "No orchestrator")
	if got := do("pause"); got["status"] != orchestrators.StatusPaused {
		t.Fatalf("paused: %v", got)
	}
	do("resume")
	if got := do("archive"); got["status"] != orchestrators.StatusCancelled || got["archived"] != true {
		t.Fatalf("archived: %v", got)
	}
	list := func(args map[string]any) int {
		got, err := control.RunTool(h, "list_orchestrators", "me", args)
		if err != nil {
			t.Fatal(err)
		}
		return len(got.([]map[string]any))
	}
	if list(nil) != 0 || list(map[string]any{"archived": true}) != 1 {
		t.Fatal("archived ones are listed apart")
	}
	do("restore")
	refusal(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "t1", "action": "cancel"}, "already ended")
	if o, _ := a.orchestratorMeta("t1"); o.ArchivedAt != 0 {
		t.Fatal("not restored")
	}

	// A team a bot keeps is named as managed by it, and nobody else may steer it.
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == "lead-s" {
				cfg.Sessions[i].BotRun = &config.BotRun{BotID: "b1", ReadOnly: true}
			}
		}
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID == "t1" {
				cfg.Orchestrators[i].Status = orchestrators.StatusActive
			}
		}
	})
	listed, err := control.RunTool(h, "list_orchestrators", "me", nil)
	if err != nil {
		t.Fatal(err)
	}
	if got := listed.([]map[string]any)[0]["managedBy"]; got != "Ada" {
		t.Fatalf("managedBy = %v, want Ada", got)
	}
	refusal(t, h, "manage_orchestrator", "me", map[string]any{"orchestratorId": "t1", "action": "pause"}, "managed by Ada")
	if got := run(t, h, "manage_orchestrator", "bot-s", map[string]any{"orchestratorId": "t1", "action": "pause"}); got["status"] != orchestrators.StatusPaused {
		t.Fatalf("own bot paused: %v", got)
	}
	if err := a.SetOrchestratorMemberState("t1", "builder-s", "dismissed"); err == nil {
		t.Fatal("user SetOrchestratorMemberState must refuse a bot-kept team")
	}
	if got := run(t, h, "manage_orchestrator", "bot-s", map[string]any{"orchestratorId": "t1", "action": "resume"}); got["status"] != orchestrators.StatusActive {
		t.Fatalf("own bot resumed: %v", got)
	}
	if got := run(t, h, "manage_orchestrator", "bot-s", map[string]any{"orchestratorId": "t1", "action": "cancel"}); got["status"] != orchestrators.StatusCancelled {
		t.Fatalf("own bot cancelled: %v", got)
	}
	if got := run(t, h, "manage_orchestrator", "bot-s", map[string]any{"orchestratorId": "t1", "action": "archive"}); got["archived"] != true {
		t.Fatalf("own bot archived: %v", got)
	}
	if got := run(t, h, "manage_orchestrator", "bot-s", map[string]any{"orchestratorId": "t1", "action": "restore"}); got["archived"] != false {
		t.Fatalf("own bot restored: %v", got)
	}
}

func TestSendOrchestratorMessageUnpausesPausedOrchestrator(t *testing.T) {
	a, _, _ := newTestControl(t)
	if err := a.PauseOrchestrator("t1"); err != nil {
		t.Fatal(err)
	}
	if err := a.SendOrchestratorMessage("t1", "lead-s", "Pick up from step 2.", ""); err != nil {
		t.Fatal(err)
	}
	if o, _ := a.orchestratorMeta("t1"); o.Status != orchestrators.StatusActive {
		t.Fatalf("status after SendOrchestratorMessage = %q, want %q", o.Status, orchestrators.StatusActive)
	}
}

func TestAnAgentChangesSettings(t *testing.T) {
	a, h, _ := newTestControl(t)
	change := func(changes map[string]any) (any, error) {
		return control.RunTool(h, "update_settings", "me", map[string]any{"changes": changes})
	}
	// How the app looks is simply changed.
	if _, err := change(map[string]any{"uiZoom": 110.0, "sidebarLayout": "project", "composerGlow": false}); err != nil {
		t.Fatal(err)
	}
	cfg := a.store.Get()
	if cfg.UiZoom != 110 || cfg.SidebarLayout != "project" || config.BoolOr(cfg.ComposerGlow, true) {
		t.Fatalf("saved %d %q %v", cfg.UiZoom, cfg.SidebarLayout, cfg.ComposerGlow)
	}
	// What decides more than that is asked, and one no leaves all of it alone.
	asked := answerNext(t, a, "me", "deny")
	if _, err := change(map[string]any{"uiZoom": 100.0, "resumeAfterLimit": true, "instructions": "Be brief."}); err == nil || !strings.Contains(err.Error(), "said no") {
		t.Fatalf("err = %v", err)
	}
	ask := <-asked
	want := []chat.ApprovalChange{
		{Name: "Continue after usage limits", From: "Off", To: "On"},
		{Name: "Instructions for every agent", To: "Be brief.", Text: true},
	}
	if ask.Title != "Change 2 settings" || len(ask.Changes) != 2 || ask.Changes[0] != want[0] || ask.Changes[1] != want[1] {
		t.Fatalf("asked %+v", ask)
	}
	if cfg := a.store.Get(); cfg.UiZoom != 110 || cfg.ResumeAfterLimit || cfg.AgentInstructions != nil {
		t.Fatal("a no changed something")
	}
	answerNext(t, a, "me", "allow")
	if _, err := change(map[string]any{"instructions": "Be brief."}); err != nil {
		t.Fatal(err)
	}
	if got := a.GetAgentInstructions().Shared; got != "Be brief." {
		t.Fatalf("instructions = %q", got)
	}
	// As it is already: nothing to ask.
	if _, err := change(map[string]any{"instructions": "Be brief."}); err != nil {
		t.Fatal(err)
	}
	// Nobody can be asked in a terminal.
	a.updateSessionMeta("me", func(m *config.SessionMeta) { m.View = "cli" })
	if _, err := change(map[string]any{"resumeAfterLimit": true}); err == nil || !strings.Contains(err.Error(), "chat view") {
		t.Fatalf("err = %v", err)
	}
}

func TestEverySettingReadsAsItTakes(t *testing.T) {
	needsAScreen(t)
	a, h, _ := newTestControl(t)
	a.ReportWindowSetting(windowAutoSave, true)
	seen := map[string]bool{}
	for _, s := range a.agentSettings() {
		if seen[s.Key] || s.Name == "" || s.About == "" {
			t.Errorf("%q is listed twice or says nothing", s.Key)
		}
		seen[s.Key] = true
		now := s.Read()
		// No agent is on where none is installed.
		if s.Key == "defaultAgent" && len(s.Choices) == 0 {
			continue
		}
		s.Refuse = nil
		if problem := s.Problem(now); problem != "" {
			t.Errorf("%s reads %v, which it would not take: %s", s.Key, now, problem)
		}
	}
	for _, key := range []string{"theme", "fontSize", "notchMode", "editorAutoSave", "keepAwakeMode", "updates.installWhenIdle", "plugins.updatePlugins"} {
		if !seen[key] {
			t.Errorf("no setting %q", key)
		}
	}
	if _, err := control.RunTool(h, "read_settings", "bot-s", nil); err != nil {
		t.Fatal(err)
	}
}
