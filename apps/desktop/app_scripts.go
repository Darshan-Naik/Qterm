package main

import (
	"fmt"
	"strings"

	"qterm/internal/config"
	"qterm/internal/projectscripts"
)

// ProjectScripts returns what the project can run, read from dir (a
// worktree or subfolder the user is working in) or the project's own folder
// when dir is empty, with the user's own scripts for it. Nil when there is none.
func (a *App) ProjectScripts(projectID, dir string) *projectscripts.Scripts {
	override := ""
	var custom []projectscripts.Script
	if p, ok := a.projects.Get(projectID); ok {
		override = p.PackageManager
		for _, c := range p.CustomScripts {
			custom = append(custom, projectscripts.Script{Name: c.Name, Command: c.Command, CustomID: c.ID})
		}
		if strings.TrimSpace(dir) == "" {
			dir = p.Path
		}
	}
	return projectscripts.WithCustom(projectscripts.Read(strings.TrimSpace(dir), override), custom)
}

// SetProjectPackageManager stores which package manager runs the project's
// scripts. Empty goes back to the one its lock files imply.
func (a *App) SetProjectPackageManager(projectID, pm string) error {
	pm = strings.TrimSpace(pm)
	if pm != "" && !projectscripts.IsPackageManager(pm) {
		return fmt.Errorf("unknown package manager %q", pm)
	}
	if _, ok := a.projects.Get(projectID); !ok {
		return fmt.Errorf("project not found")
	}
	return a.projects.SetPackageManager(projectID, pm)
}

// SaveCustomScript adds one of the user's own scripts to a project, or changes
// the one with that id.
func (a *App) SaveCustomScript(projectID string, script config.CustomScript) error {
	return a.projects.SaveCustomScript(projectID, script)
}

// RemoveCustomScript forgets one of the user's own scripts of a project.
func (a *App) RemoveCustomScript(projectID, scriptID string) error {
	return a.projects.RemoveCustomScript(projectID, scriptID)
}
