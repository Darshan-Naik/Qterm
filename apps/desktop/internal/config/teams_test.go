package config

import "testing"

func TestNormalizeTeams_MigratesLegacyTasks(t *testing.T) {
	cfg := AppConfig{
		LegacyTasks: []TeamMeta{{ID: "t1", Title: "Ship"}},
		LegacyTaskMembers: []TeamMemberMeta{
			{LegacyTaskID: "t1", SessionID: "s1", Role: "worker"},
			{TeamID: "t1", SessionID: "s2", Role: "lead", State: ""},
		},
	}
	normalizeTeams(&cfg)
	if len(cfg.Teams) != 1 || cfg.Teams[0].ID != "t1" || cfg.Teams[0].Status != "active" {
		t.Fatalf("teams: %+v", cfg.Teams)
	}
	if len(cfg.TeamMembers) != 2 {
		t.Fatalf("members: %+v", cfg.TeamMembers)
	}
	if cfg.TeamMembers[0].TeamID != "t1" || cfg.TeamMembers[0].Role != "member" {
		t.Fatalf("worker migrate: %+v", cfg.TeamMembers[0])
	}
	if cfg.TeamMembers[1].State != "active" {
		t.Fatalf("default state: %+v", cfg.TeamMembers[1])
	}
	if cfg.LegacyTasks != nil || cfg.LegacyTaskMembers != nil {
		t.Fatal("legacy fields should clear")
	}
}
