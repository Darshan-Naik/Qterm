package main

import (
	"slices"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
	ptymgr "qterm/internal/pty"
)

func orchestratorByID(a *App, id string) OrchestratorDTO {
	for _, t := range a.ListOrchestrators() {
		if t.ID == id {
			return t
		}
	}
	return OrchestratorDTO{}
}

func TestCreateOrchestratorFromBriefStartsLead(t *testing.T) {
	a, _, delivered := newTestOrchestratorHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })

	dto, err := a.CreateOrchestrator(CreateOrchestratorInput{
		Brief: "Add rate limiting to the API\nwith tests", ProjectID: "p1",
		RoleIDs: []string{"builtin-builder"}, Lead: OrchestratorMemberInput{AdapterID: "claude"},
		Model: "opus", Effort: "high", RememberRoles: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if off := a.OrchestratorRolesOff("p1"); len(off) == 0 || slices.Contains(off, "builtin-builder") {
		t.Fatalf("the roles left out should be remembered: %v", off)
	}
	if off := a.OrchestratorRolesOff("other"); len(off) != 0 {
		t.Fatalf("for that project only: %v", off)
	}
	if dto.Title != "Add rate limiting to the API" || dto.Model != "opus" || dto.Effort != "high" {
		t.Fatalf("dto %+v", dto)
	}
	if len(dto.RoleIDs) != 2 {
		t.Fatalf("roster should be the lead plus builder: %v", dto.RoleIDs)
	}
	first := (*delivered)[dto.LeadSessionID]
	if len(first) != 1 || !strings.HasPrefix(first[0], "Start the work.") || !strings.Contains(first[0], "hire the team you need") {
		t.Fatalf("lead first turn %#v", first)
	}
	if st := a.chat.Snapshot(dto.LeadSessionID); st.Model != "opus" || st.Effort != "high" {
		t.Fatalf("choices not applied: %+v", st)
	}
	log := a.ListOrchestratorMessages(dto.ID)
	if len(log) == 0 || log[0].Kind != orchestrators.MessageKindBrief {
		t.Fatalf("brief not logged: %+v", log)
	}
	if !a.seatReadOnly(dto.LeadSessionID) {
		t.Fatal("the lead role doesn't write")
	}
	if _, err := a.CreateOrchestrator(CreateOrchestratorInput{Brief: "x", RoleIDs: []string{"nope"}}); err == nil {
		t.Fatal("an orchestrator with no hireable role should be refused")
	}
}

func TestAnyMemberHiresAndLeadIsTold(t *testing.T) {
	a, h, delivered := newTestOrchestratorHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })

	out, err := control.RunTool(h, "team_hire", "tester-s", map[string]any{
		"role": "builder", "title": "flaky fix", "charter": "Fix the flaky test.",
	})
	if err != nil {
		t.Fatalf("member hire: %v", err)
	}
	id := out.(map[string]any)["memberId"].(string)
	if out.(map[string]any)["reportsTo"] != "tester-s" {
		t.Fatalf("should report to its hirer: %#v", out)
	}
	if msgs := (*delivered)[id]; len(msgs) != 1 || !strings.Contains(msgs[0], "Begin your charter.") {
		t.Fatalf("hire first turn %#v", msgs)
	}
	if msgs := (*delivered)["lead-s"]; len(msgs) != 1 || !strings.Contains(msgs[0], "I hired flaky fix") {
		t.Fatalf("lead not told: %#v", msgs)
	}
	// The builder may release the hire it made; the tester's hire is not the builder's.
	if _, err := control.RunTool(h, "team_dismiss", "builder-s", map[string]any{"memberId": id}); err == nil {
		t.Fatal("released someone else's hire")
	}
	if _, err := control.RunTool(h, "team_dismiss", "tester-s", map[string]any{"memberId": id, "reason": "done"}); err != nil {
		t.Fatalf("own hire: %v", err)
	}
	// Interrupt needs a reason, and any member may.
	if _, err := control.RunTool(h, "team_interrupt", "tester-s", map[string]any{"memberId": "builder-s"}); err == nil {
		t.Fatal("interrupt without a reason")
	}
	if _, err := control.RunTool(h, "team_interrupt", "tester-s", map[string]any{"memberId": "builder-s", "reason": "wrong file"}); err != nil {
		t.Fatalf("member interrupt: %v", err)
	}
	kinds := map[string]bool{}
	for _, m := range a.ListOrchestratorMessages("t1") {
		kinds[m.Kind] = true
	}
	for _, k := range []string{orchestrators.MessageKindHire, orchestrators.MessageKindDismiss, orchestrators.MessageKindNote} {
		if !kinds[k] {
			t.Fatalf("log missing %s: %v", k, kinds)
		}
	}
}

func TestHireCapAndReopen(t *testing.T) {
	a, h, _ := newTestOrchestratorHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })
	for i := 0; i < orchestrators.MaxMembers-3; i++ {
		if _, err := control.RunTool(h, "team_hire", "lead-s", map[string]any{"role": "builder", "title": "b", "charter": "c"}); err != nil {
			t.Fatalf("hire %d: %v", i, err)
		}
	}
	if _, err := control.RunTool(h, "team_hire", "lead-s", map[string]any{"role": "builder", "title": "b", "charter": "c"}); err == nil || !strings.Contains(err.Error(), "limit") {
		t.Fatalf("expected the cap, got %v", err)
	}
	a.updateOrchestrator("t1", func(tm *config.OrchestratorMeta) { tm.Status = orchestrators.StatusDone })
	_, _ = control.RunTool(h, "team_dismiss", "lead-s", map[string]any{"memberId": "builder-s"})
	if _, err := control.RunTool(h, "team_hire", "lead-s", map[string]any{"role": "tester", "title": "again", "charter": "c"}); err != nil {
		t.Fatalf("hire after done: %v", err)
	}
	if orchestratorByID(a, "t1").Status != orchestrators.StatusActive {
		t.Fatal("hiring should reopen the orchestrator")
	}
}

func TestFinishNeedsTwoRolesAndRequiredSkills(t *testing.T) {
	a, h, _ := newTestOrchestratorHarness(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.OrchestratorMembers = cfg.OrchestratorMembers[:1]
	})
	if _, err := control.RunTool(h, "team_finish", "lead-s", map[string]any{"summary": "solo"}); err == nil || !strings.Contains(err.Error(), "only 1 role") {
		t.Fatalf("solo finish: %v", err)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.OrchestratorMembers = append(cfg.OrchestratorMembers, config.OrchestratorMemberMeta{
			OrchestratorID: "t1", SessionID: "builder-s", Role: "builder", Name: "api", State: "active",
			SkillsRequired: []string{"lint"},
		})
	})
	if _, err := control.RunTool(h, "team_finish", "lead-s", map[string]any{"summary": "x"}); err == nil || !strings.Contains(err.Error(), "api (builder): lint") {
		t.Fatalf("skill gap: %v", err)
	}
	if got := orchestratorByID(a, "t1").MissingSkills; len(got) != 1 || got[0].Skills[0] != "lint" {
		t.Fatalf("dto missing skills %+v", got)
	}
	a.noteSkillUse("builder-s", "web:lint")
	if _, err := control.RunTool(h, "team_finish", "lead-s", map[string]any{"summary": "x"}); err != nil {
		t.Fatalf("finish after skill: %v", err)
	}
}

func TestGateWaitsForTheDecision(t *testing.T) {
	a, h, _ := newTestOrchestratorHarness(t)
	a.updateOrchestrator("t1", func(tm *config.OrchestratorMeta) { tm.ApprovalMode = orchestrators.ApprovalGated })

	done := make(chan map[string]any, 1)
	go func() {
		out, _ := control.RunTool(h, "team_request_gate", "builder-s", map[string]any{"checkpoint": "pre-commit", "summary": "commit?"})
		done <- out.(map[string]any)
	}()
	var gate *config.OrchestratorGateMeta
	for i := 0; i < 200 && gate == nil; i++ {
		time.Sleep(5 * time.Millisecond)
		gate = orchestratorByID(a, "t1").OpenGate
	}
	if gate == nil {
		t.Fatal("no open gate")
	}
	select {
	case <-done:
		t.Fatal("gate returned before a decision")
	case <-time.After(20 * time.Millisecond):
	}
	if err := a.ResolveOrchestratorGate(ResolveOrchestratorGateDecision{GateID: gate.ID, Decision: orchestrators.GateRejected, Note: "not yet"}); err != nil {
		t.Fatal(err)
	}
	out := <-done
	if out["decision"] != orchestrators.GateRejected || out["note"] != "not yet" {
		t.Fatalf("gate result %#v", out)
	}

	// Pausing releases a held gate as rejected.
	go func() {
		out, _ := control.RunTool(h, "team_request_gate", "builder-s", map[string]any{"checkpoint": "push", "summary": "push?"})
		done <- out.(map[string]any)
	}()
	for i := 0; i < 200 && orchestratorByID(a, "t1").OpenGate == nil; i++ {
		time.Sleep(5 * time.Millisecond)
	}
	if err := a.PauseOrchestrator("t1"); err != nil {
		t.Fatal(err)
	}
	if out := <-done; out["decision"] != orchestrators.GateRejected {
		t.Fatalf("paused gate %#v", out)
	}

	// Nobody answers: it times out rejected.
	_ = a.ResumeOrchestrator("t1")
	a.gateTimeout = 30 * time.Millisecond
	out, _ = func() (map[string]any, error) {
		o, err := control.RunTool(h, "team_request_gate", "builder-s", map[string]any{"checkpoint": "x", "summary": "y"})
		return o.(map[string]any), err
	}()
	if out["decision"] != orchestrators.GateRejected || !strings.Contains(out["note"].(string), "Nobody answered") {
		t.Fatalf("timeout %#v", out)
	}
}

func TestCancelAndArchiveOrchestrator(t *testing.T) {
	a, _, _ := newTestOrchestratorHarness(t)
	if err := a.SetOrchestratorArchived("t1", true); err != nil {
		t.Fatal(err)
	}
	dto := orchestratorByID(a, "t1")
	if dto.Status != orchestrators.StatusCancelled || dto.ArchivedAt == 0 {
		t.Fatalf("archive should cancel first: %+v", dto)
	}
	for _, m := range dto.Members {
		if m.SessionID == "lead-s" && m.State == "dismissed" {
			t.Fatal("the lead stays")
		}
		if m.SessionID != "lead-s" && m.State != "dismissed" {
			t.Fatalf("member %s not released", m.SessionID)
		}
	}
	if err := a.SetOrchestratorArchived("t1", false); err != nil || orchestratorByID(a, "t1").ArchivedAt != 0 {
		t.Fatal("restore")
	}
}

func TestReadOnlySeats(t *testing.T) {
	a, _, _ := newTestOrchestratorHarness(t)
	if a.seatReadOnly("builder-s") || !a.seatReadOnly("tester-s") || a.seatReadOnly("not-on-a-orchestrator") {
		t.Fatal("read-only follows the role's writes flag")
	}
}

func TestUserTypingIntoMemberChatIsLogged(t *testing.T) {
	a, _, _ := newTestOrchestratorHarness(t)
	if _, err := a.ChatSend("builder-s", "use strict mode", nil); err != nil {
		t.Fatal(err)
	}
	log := a.ListOrchestratorMessages("t1")
	if len(log) != 1 || log[0].Kind != orchestrators.MessageKindUser || log[0].ToSessionID != "builder-s" {
		t.Fatalf("log %+v", log)
	}
}
