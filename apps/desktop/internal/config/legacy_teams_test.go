package config

import (
	"encoding/json"
	"strings"
	"testing"
)

const teamsConfig = `{
	"theme": "dark",
	"teams": [{"id": "t1", "title": "Ship", "projectId": "p1", "leadSessionId": "s1", "status": "active", "cwd": "/wt"}],
	"teamMembers": [{"teamId": "t1", "sessionId": "s1", "role": "lead"}, {"teamId": "t1", "sessionId": "s2", "role": "builder", "reportsTo": "s1"}],
	"teamGates": [{"id": "g1", "teamId": "t1", "sessionId": "s2", "checkpoint": "pre-commit", "summary": "ok?", "at": 5}],
	"teamRoles": [{"id": "r1", "name": "builder", "label": "Builder", "enabled": true}],
	"teamRolesOff": {"p1": ["r1"]},
	"sessions": [{"id": "s2", "name": "api", "createdBy": "team"}, {"id": "s3", "name": "mine"}],
	"layouts": {"p1": {"type": "leaf", "sessionId": "qterm-team:t1", "tabs": ["s3", "qterm-team:t1"]}}
}`

func TestConfigFromBeforeTheRenameLoads(t *testing.T) {
	cfg := AppConfig{UiZoom: 90}
	if err := json.Unmarshal([]byte(teamsConfig), &cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.Theme != "dark" || cfg.UiZoom != 90 {
		t.Fatalf("the rest of it: %q %d", cfg.Theme, cfg.UiZoom)
	}
	if len(cfg.Orchestrators) != 1 || cfg.Orchestrators[0].Title != "Ship" || cfg.Orchestrators[0].Cwd != "/wt" {
		t.Fatalf("orchestrators %+v", cfg.Orchestrators)
	}
	if m := cfg.OrchestratorMembers; len(m) != 2 || m[1].OrchestratorID != "t1" || m[1].ReportsTo != "s1" {
		t.Fatalf("members %+v", m)
	}
	if g := cfg.OrchestratorGates; len(g) != 1 || g[0].OrchestratorID != "t1" || g[0].Checkpoint != "pre-commit" {
		t.Fatalf("gates %+v", g)
	}
	if len(cfg.OrchestratorRoles) != 1 || len(cfg.OrchestratorRolesOff["p1"]) != 1 {
		t.Fatalf("roles %+v off %+v", cfg.OrchestratorRoles, cfg.OrchestratorRolesOff)
	}
	if cfg.Sessions[0].CreatedBy != "orchestrator" || cfg.Sessions[1].CreatedBy != "" {
		t.Fatalf("sessions %+v", cfg.Sessions)
	}
	if l := cfg.Layouts["p1"]; l.SessionID != "qterm-orchestrator:t1" || l.Tabs[1] != "qterm-orchestrator:t1" {
		t.Fatalf("layout %+v", l)
	}

	saved, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(saved), "team") {
		t.Fatalf("saved under the old names: %s", saved)
	}
	var again AppConfig
	if err := json.Unmarshal(saved, &again); err != nil || len(again.OrchestratorMembers) != 2 || again.OrchestratorGates[0].OrchestratorID != "t1" {
		t.Fatalf("again %+v %v", again, err)
	}
}

func TestOrchestratorsWinOverLeftoverTeams(t *testing.T) {
	var cfg AppConfig
	raw := `{"orchestrators": [{"id": "o1"}], "orchestratorMembers": [{"orchestratorId": "o1", "sessionId": "s"}], "teams": [{"id": "t1"}], "teamMembers": [{"teamId": "t1", "sessionId": "x"}]}`
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		t.Fatal(err)
	}
	if len(cfg.Orchestrators) != 1 || cfg.Orchestrators[0].ID != "o1" || len(cfg.OrchestratorMembers) != 1 {
		t.Fatalf("got %+v", cfg)
	}
}
