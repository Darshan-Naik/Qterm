package main

import (
	"qterm/internal/config"
)

func (a *App) ListProjectGroups() []config.ProjectGroup {
	if a.projects == nil {
		return []config.ProjectGroup{}
	}
	return a.projects.ListGroups()
}

func (a *App) CreateProjectGroup(name string) (config.ProjectGroup, error) {
	return a.projects.CreateGroup(name)
}

func (a *App) RenameProjectGroup(id, name string) error {
	return a.projects.RenameGroup(id, name)
}

func (a *App) RemoveProjectGroup(id string) error {
	return a.projects.RemoveGroup(id)
}

func (a *App) ReorderProjectGroups(orderedIDs []string) error {
	return a.projects.ReorderGroups(orderedIDs)
}

func (a *App) SetActiveProjectGroup(id string) error {
	return a.projects.SetActiveGroup(id)
}

// ReorderProjects saves the sidebar order of projects.
func (a *App) ReorderProjects(orderedIDs []string) error {
	return a.projects.Reorder(orderedIDs)
}

func (a *App) MoveProjectToGroup(projectID, groupID string) error {
	return a.projects.MoveProjectToGroup(projectID, groupID)
}

func (a *App) SetProjectColor(id, color string) error {
	if err := a.projects.SetProjectColor(id, color); err != nil {
		return err
	}
	a.refreshSessionNames() // its sessions wear the colour
	return nil
}

func (a *App) ListProjectColors() []string {
	if a.projects == nil {
		return []string{}
	}
	return a.projects.ListColors()
}

func (a *App) ActiveProjectGroupID() string {
	if a.projects == nil {
		return ""
	}
	return a.projects.ActiveGroupID()
}
