package main

import (
	"maps"
	"slices"

	"qterm/internal/config"
	"qterm/internal/project"
	"qterm/internal/teams"
)

// TeamRolesOff are the roles a project's new teams start without.
func (a *App) TeamRolesOff(projectID string) []string {
	if a.store == nil {
		return nil
	}
	if projectID == "" {
		projectID = project.HomeID
	}
	return a.store.Get().TeamRolesOff[projectID]
}

// rememberTeamRoles keeps which of the enabled roles a team was started without.
func (a *App) rememberTeamRoles(projectID string, enabled []teams.RoleSpec, picked []string) {
	off := []string{}
	for _, r := range enabled {
		if !slices.Contains(picked, r.ID) {
			off = append(off, r.ID)
		}
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		all := maps.Clone(cfg.TeamRolesOff)
		if all == nil {
			all = map[string][]string{}
		}
		all[projectID] = off
		if len(off) == 0 {
			delete(all, projectID)
		}
		cfg.TeamRolesOff = all
	})
}
