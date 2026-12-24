package config

import (
	"bytes"
	"encoding/json"
)

// Orchestrators were called teams up to 2.1. A config saved then holds them
// under the old keys, which are read here once: the next save writes the new
// ones.

type legacyTeamConfig struct {
	Teams       []OrchestratorMeta     `json:"teams"`
	TeamMembers []legacyTeamMember     `json:"teamMembers"`
	TeamGates   []legacyTeamGate       `json:"teamGates"`
	TeamRoles   []OrchestratorRoleMeta `json:"teamRoles"`
	RolesOff    map[string][]string    `json:"teamRolesOff"`
}

type legacyTeamMember struct {
	OrchestratorMemberMeta
	TeamID string `json:"teamId"`
}

type legacyTeamGate struct {
	OrchestratorGateMeta
	TeamID string `json:"teamId"`
}

const (
	legacyCreatedByTeam   = "team"
	createdByOrchestrator = "orchestrator"
	// Tab ids in saved layouts, as they start in the file.
	legacyTeamTab   = `"qterm-team:`
	orchestratorTab = `"qterm-orchestrator:`
)

// UnmarshalJSON reads a config of any version.
func (cfg *AppConfig) UnmarshalJSON(data []byte) error {
	type plain AppConfig
	data = bytes.ReplaceAll(data, []byte(legacyTeamTab), []byte(orchestratorTab))
	if err := json.Unmarshal(data, (*plain)(cfg)); err != nil {
		return err
	}
	var old legacyTeamConfig
	if json.Unmarshal(data, &old) == nil {
		cfg.adoptTeams(old)
	}
	return nil
}

// adoptTeams fills in what the config doesn't have under the new names.
func (cfg *AppConfig) adoptTeams(old legacyTeamConfig) {
	if len(cfg.Orchestrators) == 0 && len(old.Teams) > 0 {
		cfg.Orchestrators = old.Teams
		for _, m := range old.TeamMembers {
			m.OrchestratorID = m.TeamID
			cfg.OrchestratorMembers = append(cfg.OrchestratorMembers, m.OrchestratorMemberMeta)
		}
		for _, g := range old.TeamGates {
			g.OrchestratorID = g.TeamID
			cfg.OrchestratorGates = append(cfg.OrchestratorGates, g.OrchestratorGateMeta)
		}
	}
	if len(cfg.OrchestratorRoles) == 0 {
		cfg.OrchestratorRoles = old.TeamRoles
	}
	if len(cfg.OrchestratorRolesOff) == 0 {
		cfg.OrchestratorRolesOff = old.RolesOff
	}
	for i := range cfg.Sessions {
		if cfg.Sessions[i].CreatedBy == legacyCreatedByTeam {
			cfg.Sessions[i].CreatedBy = createdByOrchestrator
		}
	}
}
