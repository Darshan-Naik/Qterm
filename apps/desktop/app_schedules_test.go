package main

import (
	"context"
	"testing"
	"time"

	"qterm/internal/automations"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/sessionlaunch"
)

type stubAutoHost struct {
	block chan struct{}
}

func (s *stubAutoHost) IsBusy(string) bool                                    { return false }
func (s *stubAutoHost) OpenSession(string) bool                               { return true }
func (s *stubAutoHost) RetireSession(string)                                  {}
func (s *stubAutoHost) StartSession(a automations.Automation) (string, error) { return "s-new", nil }
func (s *stubAutoHost) Deliver(string, string) error                          { return nil }
func (s *stubAutoHost) Interrupt(string) error                                { return nil }
func (s *stubAutoHost) Persist([]automations.Automation)                      {}
func (s *stubAutoHost) EmitChanged()                                          {}
func (s *stubAutoHost) ApplyChoices(string, automations.ChatChoices)          {}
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

func TestAutomationsControlTools(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	host := &stubAutoHost{block: make(chan struct{})}
	a := &App{
		store:       store,
		automations: automations.NewService(nil, host),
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

	// Orchestrator member cannot create a "same" session automation, must use "fresh".
	if _, err := control.RunTool(ch, "automations_create", "member-s", map[string]any{
		"name": "Bad", "prompt": "Check", "everyMinutes": float64(30), "session": "same",
	}); err == nil {
		t.Fatal("expected refusal for team member scheduling own session")
	}

	// User creates a "same" session automation -> bound to user-s.
	created, err := control.RunTool(ch, "automations_create", "user-s", map[string]any{
		"name": "CI Poll", "prompt": "Check CI", "everyMinutes": float64(15), "session": "this",
	})
	if err != nil {
		t.Fatalf("automations_create: %v", err)
	}
	cm := created.(map[string]any)
	autoID := cm["automationId"].(string)
	if cm["sessionId"] != "user-s" {
		t.Fatalf("expected sessionId=user-s, got %#v", cm["sessionId"])
	}

	// Calling automations_run_now on own active session is refused.
	if _, err := control.RunTool(ch, "automations_run_now", "user-s", map[string]any{"automationId": autoID}); err == nil {
		t.Fatal("expected refusal running automation targeting caller's own session")
	}

	// Update expiry to never (0) and switch to fresh session so RunNow + Cancel work.
	updated, err := control.RunTool(ch, "automations_update", "user-s", map[string]any{
		"automationId": autoID, "expiresInDays": float64(0), "session": "fresh",
	})
	if err != nil {
		t.Fatalf("automations_update: %v", err)
	}
	if updated.(map[string]any)["expiresAt"] != nil {
		t.Fatalf("expected nil expiresAt, got %#v", updated.(map[string]any)["expiresAt"])
	}

	// Start manual run and cancel it via automations_cancel.
	if _, err := control.RunTool(ch, "automations_run_now", "user-s", map[string]any{"automationId": autoID}); err != nil {
		t.Fatalf("automations_run_now: %v", err)
	}
	if _, err := control.RunTool(ch, "automations_cancel", "user-s", map[string]any{"automationId": autoID}); err != nil {
		t.Fatalf("automations_cancel: %v", err)
	}
}
