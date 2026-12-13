package main

import (
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/teams"
)

func TestTeamPauseResumeAndGate(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Teams = []config.TeamMeta{{
			ID: "t1", Title: "Ship", LeadSessionID: "lead",
			Status: teams.StatusActive, ApprovalMode: teams.ApprovalGated,
			CreatedAt: time.Now(),
		}}
		cfg.TeamMembers = []config.TeamMemberMeta{
			{TeamID: "t1", SessionID: "lead", Role: "lead", RoleID: teams.LeadRoleID, State: "active"},
			{TeamID: "t1", SessionID: "m1", Role: "builder", RoleID: "builtin-builder", State: "active"},
		}
	})

	gate, err := a.RequestTeamGate("t1", "m1", "pre-commit", "Ready to commit?")
	if err != nil || gate.Decision != "" {
		t.Fatalf("gate: %+v %v", gate, err)
	}
	dto := a.ListTeams()[0]
	if dto.Status != teams.StatusAwaitingApproval || dto.OpenGate == nil {
		t.Fatalf("awaiting: %+v", dto)
	}
	if err := a.ResolveTeamGate(ResolveTeamGateDecision{
		GateID: gate.ID, Decision: teams.GateApproved, Note: "ship it",
	}); err != nil {
		t.Fatal(err)
	}
	dto = a.ListTeams()[0]
	if dto.Status != teams.StatusActive || dto.OpenGate != nil {
		t.Fatalf("after resolve: %+v", dto)
	}

	if err := a.PauseTeam("t1"); err != nil {
		t.Fatal(err)
	}
	if a.ListTeams()[0].Status != teams.StatusPaused {
		t.Fatal("expected paused")
	}
	if err := a.ResumeTeam("t1"); err != nil {
		t.Fatal(err)
	}
	if a.ListTeams()[0].Status != teams.StatusActive {
		t.Fatal("expected active")
	}
}

func TestTeamRolesLibrary(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	a := &App{store: store}
	roles := a.ListTeamRoles()
	if len(roles) < 6 {
		t.Fatalf("roles: %d", len(roles))
	}
	saved, err := a.SaveTeamRole(config.TeamRoleMeta{
		ID: "builtin-builder", Name: "builder", Label: "Builder+",
		Description: "Custom", SystemPrompt: "Build carefully.", Writes: true, Enabled: true, BuiltIn: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if saved.Label != "Builder+" {
		t.Fatalf("save: %+v", saved)
	}
	reset, err := a.ResetTeamRole("builtin-builder")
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
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Teams = []config.TeamMeta{{
			ID: "t1", Title: "Fast", Status: teams.StatusActive,
			ApprovalMode: teams.ApprovalAutonomous, CreatedAt: time.Now(),
		}}
	})
	gate, err := a.RequestTeamGate("t1", "lead", "done", "Ship?")
	if err != nil {
		t.Fatal(err)
	}
	if gate.Decision != teams.GateApproved {
		t.Fatalf("want auto-approve, got %+v", gate)
	}
}
