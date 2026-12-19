package main

import (
	"fmt"
	"strings"

	"qterm/internal/projectscripts"
)

// ProjectScripts returns what the project can run, read from dir (a
// worktree or subfolder the user is working in) or the project's own folder
// when dir is empty. Nil when there is nothing the runner knows.
func (a *App) ProjectScripts(projectID, dir string) *projectscripts.Scripts {
	override := ""
	if p, ok := a.projects.Get(projectID); ok {
		override = p.PackageManager
		if strings.TrimSpace(dir) == "" {
			dir = p.Path
		}
	}
	return projectscripts.Read(strings.TrimSpace(dir), override)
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
