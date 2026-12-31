package main

import (
	"maps"

	"qterm/internal/bots"
	"qterm/internal/config"
)

// removeProjectWork takes a project off the app with everything that only
// means something in it: its orchestrators, schedules, browser tabs and the agents
// and shells running there. A bot's jobs about it are the bot's, and stay. remove drops the project itself.
func (a *App) removeProjectWork(id string, remove func() error) error {
	if a.store == nil {
		return remove()
	}
	cfg := a.store.Get()
	removedLayout := cfg.Layouts[id]
	for _, t := range cfg.Orchestrators {
		if t.ProjectID == id {
			_ = a.deleteOrchestrator(t.ID)
		}
	}
	if err := remove(); err != nil {
		return err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		bots.RemoveProject(cfg, id)
		cfg.OrchestratorRolesOff = maps.Clone(cfg.OrchestratorRolesOff)
		delete(cfg.OrchestratorRolesOff, id)
	})
	for _, s := range cfg.Sessions {
		if s.ProjectID == id {
			a.stopSession(s.ID)
		}
	}
	if a.schedules != nil {
		for _, sched := range a.schedules.List() {
			if sched.ProjectID == id {
				_ = a.schedules.Delete(sched.ID)
			}
		}
	}
	if a.browser != nil {
		for _, tab := range a.browser.List([]string{id}) {
			_ = a.BrowserClose(tab.ID)
		}
		a.closeBrowserTabsRemovedWithLayout(removedLayout)
		a.browser.RemoveNotes(id)
	}
	a.emit("sessions:changed")
	a.emit("bots:changed")
	return nil
}
