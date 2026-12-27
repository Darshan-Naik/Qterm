package main

import (
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/orchestrators"
)

func TestOrchestratorPauseResumeAndGate(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{
			ID: "t1", Title: "Ship", LeadSessionID: "lead",
			Status: orchestrators.StatusActive, ApprovalMode: orchestrators.ApprovalGated,
			CreatedAt: time.Now(),
		}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "lead", Role: "lead", RoleID: orchestrators.LeadRoleID, State: "active"},
			{OrchestratorID: "t1", SessionID: "m1", Role: "builder", RoleID: "builtin-builder", State: "active"},
		}
	})

	gate, err := a.RequestOrchestratorGate("t1", "m1", "pre-commit", "Ready to commit?")
	if err != nil || gate.Decision != "" {
		t.Fatalf("gate: %+v %v", gate, err)
	}
	dto := a.ListOrchestrators()[0]
	if dto.Status != orchestrators.StatusAwaitingApproval || dto.OpenGate == nil {
		t.Fatalf("awaiting: %+v", dto)
	}
	if err := a.ResolveOrchestratorGate(ResolveOrchestratorGateDecision{
		GateID: gate.ID, Decision: orchestrators.GateApproved, Note: "ship it",
	}); err != nil {
		t.Fatal(err)
	}
	dto = a.ListOrchestrators()[0]
	if dto.Status != orchestrators.StatusActive || dto.OpenGate != nil {
		t.Fatalf("after resolve: %+v", dto)
	}

	if err := a.PauseOrchestrator("t1"); err != nil {
		t.Fatal(err)
	}
	if a.ListOrchestrators()[0].Status != orchestrators.StatusPaused {
		t.Fatal("expected paused")
	}
	if err := a.ResumeOrchestrator("t1"); err != nil {
		t.Fatal(err)
	}
	if a.ListOrchestrators()[0].Status != orchestrators.StatusActive {
		t.Fatal("expected active")
	}
}

func TestOrchestratorRolesLibrary(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	roles := a.ListOrchestratorRoles()
	if len(roles) < 6 {
		t.Fatalf("roles: %d", len(roles))
	}
	saved, err := a.SaveOrchestratorRole(config.OrchestratorRoleMeta{
		ID: "builtin-builder", Name: "builder", Label: "Builder+",
		Description: "Custom", SystemPrompt: "Build carefully.", Writes: true, Enabled: true, BuiltIn: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if saved.Label != "Builder+" {
		t.Fatalf("save: %+v", saved)
	}
	reset, err := a.ResetOrchestratorRole("builtin-builder")
	if err != nil {
		t.Fatal(err)
	}
	if reset.Label != "Builder" {
		t.Fatalf("reset: %+v", reset)
	}
}

func TestAutonomousGateAutoApproves(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{
			ID: "t1", Title: "Fast", Status: orchestrators.StatusActive,
			ApprovalMode: orchestrators.ApprovalAutonomous, CreatedAt: time.Now(),
		}}
	})
	gate, err := a.RequestOrchestratorGate("t1", "lead", "done", "Ship?")
	if err != nil {
		t.Fatal(err)
	}
	if gate.Decision != orchestrators.GateApproved {
		t.Fatalf("want auto-approve, got %+v", gate)
	}
}
