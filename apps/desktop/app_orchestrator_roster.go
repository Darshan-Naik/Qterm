package main

import (
	"maps"
	"slices"

	"qterm/internal/config"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
)

// OrchestratorRolesOff are the roles a project's new orchestrators start without.
func (a *App) OrchestratorRolesOff(projectID string) []string {
	if a.store == nil {
		return nil
	}
	if projectID == "" {
		projectID = project.HomeID
	}
	return a.store.Get().OrchestratorRolesOff[projectID]
}

// rememberOrchestratorRoles keeps which of the enabled roles an orchestrator was started without.
func (a *App) rememberOrchestratorRoles(projectID string, enabled []orchestrators.RoleSpec, picked []string) {
	off := []string{}
	for _, r := range enabled {
		if !slices.Contains(picked, r.ID) {
			off = append(off, r.ID)
		}
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		all := maps.Clone(cfg.OrchestratorRolesOff)
		if all == nil {
			all = map[string][]string{}
		}
		all[projectID] = off
		if len(off) == 0 {
			delete(all, projectID)
		}
		cfg.OrchestratorRolesOff = all
	})
}
