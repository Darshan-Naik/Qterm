package main

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

func newTestOrchestratorHarness(t *testing.T) (*App, *controlHost, *map[string][]string) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	delivered := map[string][]string{}
	a := &App{
		store:    store,
		projects: project.NewService(store),
	}
	a.chat = chat.NewManager(nil, func(sid, prompt string, _ chat.Delivery) error {
		delivered[sid] = append(delivered[sid], prompt)
		return nil
	})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: t.TempDir()}}
		cfg.Sessions = []config.SessionMeta{
			{ID: "lead-s", Name: "Ship · lead", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude"},
			{ID: "builder-s", Name: "api middleware", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude", ParentSessionID: "lead-s", CreatedBy: "orchestrator"},
			{ID: "tester-s", Name: "e2e suite", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "claude", ParentSessionID: "lead-s", CreatedBy: "orchestrator"},
		}
		cfg.Orchestrators = []config.OrchestratorMeta{{
			ID: "t1", Title: "Ship", Brief: "Ship API v2", ProjectID: "p1",
			LeadSessionID: "lead-s", Status: orchestrators.StatusActive, ApprovalMode: orchestrators.ApprovalAutonomous,
			RoleIDs:   []string{orchestrators.LeadRoleID, "builtin-builder", "builtin-tester"},
			CreatedAt: time.Now(),
		}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "lead-s", Role: managed.LeadRoleName, RoleID: orchestrators.LeadRoleID, Name: "Ship · lead", State: "active"},
			{OrchestratorID: "t1", SessionID: "builder-s", Role: "builder", RoleID: "builtin-builder", Name: "api middleware", ReportsTo: "lead-s", Writes: true, State: "active"},
			{OrchestratorID: "t1", SessionID: "tester-s", Role: "tester", RoleID: "builtin-tester", Name: "e2e suite", ReportsTo: "lead-s", Writes: false, State: "active"},
		}
	})
	return a, &controlHost{app: a}, &delivered
}

func TestOrchestratorControlTools_MessageReportInterruptPlanDismissFinish(t *testing.T) {
	a, h, delivered := newTestOrchestratorHarness(t)

	// Lead updates plan.
	if _, err := control.RunTool(h, "team_update_plan", "lead-s", map[string]any{
		"plan": "1. Build middleware\n2. Run e2e tests",
	}); err != nil {
		t.Fatalf("team_update_plan: %v", err)
	}
	// Member cannot update plan (gated by policy).
	if _, err := control.RunTool(h, "team_update_plan", "builder-s", map[string]any{"plan": "hijack"}); err == nil {
		t.Fatal("member updated plan")
	}

	// Roster includes plan & member metadata.
	rosterOut, err := control.RunTool(h, "team_roster", "builder-s", nil)
	if err != nil {
		t.Fatalf("team_roster: %v", err)
	}
	rm := rosterOut.(map[string]any)
	if !strings.Contains(rm["plan"].(string), "Build middleware") {
		t.Fatalf("plan missing in roster: %#v", rm)
	}

	// Builder messages tester with framed [Team ...] message.
	if _, err := control.RunTool(h, "team_message", "builder-s", map[string]any{
		"to": "tester-s", "kind": "handoff", "body": "Ready to verify /v2/health.", "artifacts": []any{"api/health.go"},
	}); err != nil {
		t.Fatalf("team_message: %v", err)
	}
	testerMsgs := (*delivered)["tester-s"]
	if len(testerMsgs) != 1 || !strings.HasPrefix(testerMsgs[0], "[Team handoff · builder · api middleware]") || !strings.Contains(testerMsgs[0], "- api/health.go") {
		t.Fatalf("unexpected team_message payload: %#v", testerMsgs)
	}

	// Cannot message self.
	if _, err := control.RunTool(h, "team_message", "builder-s", map[string]any{"to": "builder-s", "body": "hi"}); err == nil {
		t.Fatal("expected refusal messaging self")
	}

	// Builder reports result -> state becomes "done" and framed report reaches lead.
	if _, err := control.RunTool(h, "team_report", "builder-s", map[string]any{
		"kind": "result", "body": "Middleware done and unit tested.", "artifacts": []any{"api/mw.go"},
	}); err != nil {
		t.Fatalf("team_report: %v", err)
	}
	leadMsgs := (*delivered)["lead-s"]
	if len(leadMsgs) != 1 || !strings.HasPrefix(leadMsgs[0], "[Team result · builder · api middleware]") {
		t.Fatalf("unexpected report to lead: %#v", leadMsgs)
	}
	var builderState string
	for _, m := range a.ListOrchestrators()[0].Members {
		if m.SessionID == "builder-s" {
			builderState = m.State
		}
	}
	if builderState != "done" {
		t.Fatalf("expected builder state done, got %q", builderState)
	}

	// Lead interrupts tester with redirection.
	if _, err := control.RunTool(h, "team_interrupt", "lead-s", map[string]any{
		"memberId": "tester-s", "reason": "Skip flaky legacy test.",
	}); err != nil {
		t.Fatalf("team_interrupt: %v", err)
	}
	if msgs := (*delivered)["tester-s"]; len(msgs) != 2 || !strings.HasPrefix(msgs[1], "[Team interrupt ·") {
		t.Fatalf("unexpected interrupt message: %#v", msgs)
	}

	// Lead dismisses builder; messaging dismissed member is refused; member cannot dismiss anyone.
	if _, err := control.RunTool(h, "team_dismiss", "tester-s", map[string]any{"memberId": "builder-s"}); err == nil {
		t.Fatal("member dismissed teammate")
	}
	if _, err := control.RunTool(h, "team_dismiss", "lead-s", map[string]any{"memberId": "builder-s"}); err != nil {
		t.Fatalf("team_dismiss: %v", err)
	}
	if _, err := control.RunTool(h, "team_message", "lead-s", map[string]any{"to": "builder-s", "body": "ping"}); err == nil {
		t.Fatal("messaged dismissed member")
	}
	if _, err := control.RunTool(h, "team_dismiss", "lead-s", map[string]any{"memberId": "lead-s"}); err == nil {
		t.Fatal("lead dismissed self")
	}

	// Lead finishes orchestrator -> remaining active member (tester-s) is dismissed and status is done.
	if _, err := control.RunTool(h, "team_finish", "lead-s", map[string]any{"summary": "Shipped API v2."}); err != nil {
		t.Fatalf("team_finish: %v", err)
	}
	orchestrator := a.ListOrchestrators()[0]
	if orchestrator.Status != orchestrators.StatusDone || orchestrator.Summary != "Shipped API v2." {
		t.Fatalf("orchestrator after finish: %+v", orchestrator)
	}
	for _, m := range orchestrator.Members {
		if m.Role != managed.LeadRoleName && m.State != "dismissed" {
			t.Fatalf("expected non-lead member %s dismissed on finish, got %s", m.SessionID, m.State)
		}
	}
}

func TestOrchestratorHire_ValidatesRoleRoster(t *testing.T) {
	_, h, _ := newTestOrchestratorHarness(t)

	// Cannot hire lead or a role not in orchestrator's allowed RoleIDs.
	for _, bad := range []string{"lead", "reviewer", "wizard"} {
		if _, err := control.RunTool(h, "team_hire", "lead-s", map[string]any{
			"role": bad, "title": "x", "charter": "do x",
		}); err == nil {
			t.Errorf("expected refusal hiring role %q", bad)
		}
	}
}

func TestOrchestratorMemberLifecycleEnforcement(t *testing.T) {
	a, h, delivered := newTestOrchestratorHarness(t)

	// 1. View lock: team members and lead are locked to chat view.
	for _, sid := range []string{"lead-s", "builder-s"} {
		if err := a.SetSessionView(sid, sessionlaunch.ViewCLI); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
			t.Fatalf("expected view lock refusal for %s, got %v", sid, err)
		}
	}

	// 2. Active member: user MAY send chat message and interrupt, but MAY NOT kill/rename/archive.
	if _, err := a.ChatSend("builder-s", "Please check edge case X", nil); err != nil {
		t.Fatalf("user should be able to message active team member: %v", err)
	}
	if len((*delivered)["builder-s"]) != 1 || (*delivered)["builder-s"][0] != "Please check edge case X" {
		t.Fatalf("expected direct user message delivered, got %#v", (*delivered)["builder-s"])
	}
	if err := a.guardUserLifecycle("builder-s"); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected lifecycle lock on active member, got %v", err)
	}

	// 3. Released member: becomes readOnly in Go; ChatSend/ChatInterrupt/ChatRetry refused,
	//    while session & chat history remain readable until DeleteOrchestrator.
	if _, err := control.RunTool(h, "team_dismiss", "lead-s", map[string]any{"memberId": "builder-s"}); err != nil {
		t.Fatalf("team_dismiss: %v", err)
	}
	mgr := a.SessionManager("builder-s")
	if mgr == nil || !mgr.ReadOnly {
		t.Fatalf("expected readOnly manager after dismiss, got %+v", mgr)
	}
	if _, err := a.ChatSend("builder-s", "more work", nil); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected ChatSend refusal on dismissed member, got %v", err)
	}
	if err := a.ChatInterrupt("builder-s"); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected ChatInterrupt refusal on dismissed member, got %v", err)
	}
	if err := a.ChatRetry("builder-s"); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected ChatRetry refusal on dismissed member, got %v", err)
	}
	// History stays readable before DeleteOrchestrator!
	snap := a.GetChatState("builder-s")
	if len(snap.Items) == 0 {
		t.Fatal("expected dismissed member chat history to remain readable before DeleteOrchestrator")
	}
	if _, ok := a.sessionMeta("builder-s"); !ok {
		t.Fatal("expected dismissed member session metadata to remain until DeleteOrchestrator")
	}

	// 4. DeleteOrchestrator removes the orchestrator and all member sessions.
	if err := a.DeleteOrchestrator("t1"); err != nil {
		t.Fatalf("DeleteOrchestrator: %v", err)
	}
	if len(a.ListOrchestrators()) != 0 {
		t.Fatal("orchestrator still present after DeleteOrchestrator")
	}
	if _, ok := a.sessionMeta("builder-s"); ok {
		t.Fatal("member session should be gone after DeleteOrchestrator")
	}
}
