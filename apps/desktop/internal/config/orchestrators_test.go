package config

import "testing"

func TestNormalizeOrchestrators_MigratesLegacyTasks(t *testing.T) {
	cfg := AppConfig{
		LegacyTasks: []OrchestratorMeta{{ID: "t1", Title: "Ship"}},
		LegacyTaskMembers: []OrchestratorMemberMeta{
			{LegacyTaskID: "t1", SessionID: "s1", Role: "worker"},
			{OrchestratorID: "t1", SessionID: "s2", Role: "lead", State: ""},
		},
	}
	normalizeOrchestrators(&cfg)
	if len(cfg.Orchestrators) != 1 || cfg.Orchestrators[0].ID != "t1" || cfg.Orchestrators[0].Status != "active" {
		t.Fatalf("orchestrators: %+v", cfg.Orchestrators)
	}
	if len(cfg.OrchestratorMembers) != 2 {
		t.Fatalf("members: %+v", cfg.OrchestratorMembers)
	}
	if cfg.OrchestratorMembers[0].OrchestratorID != "t1" || cfg.OrchestratorMembers[0].Role != "member" {
		t.Fatalf("worker migrate: %+v", cfg.OrchestratorMembers[0])
	}
	if cfg.OrchestratorMembers[1].State != "active" {
		t.Fatalf("default state: %+v", cfg.OrchestratorMembers[1])
	}
	if cfg.LegacyTasks != nil || cfg.LegacyTaskMembers != nil {
		t.Fatal("legacy fields should clear")
	}
}
