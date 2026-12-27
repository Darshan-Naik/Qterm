package main

import (
	"maps"

	"qterm/internal/bots"
	"qterm/internal/config"
)

// removeProjectWork takes a project off the app with everything that only
// means something in it: its orchestrators, bot jobs, automations, browser tabs and
// the agents and shells running there. remove drops the project itself.
func (a *App) removeProjectWork(id string, remove func() error) error {
	if a.store == nil {
		return remove()
	}
	cfg := a.store.Get()
	for _, t := range cfg.Orchestrators {
		if t.ProjectID == id {
			_ = a.DeleteOrchestrator(t.ID)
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
	if a.automations != nil {
		for _, auto := range a.automations.List() {
			if auto.ProjectID == id {
				_ = a.automations.Delete(auto.ID)
			}
		}
	}
	if a.browser != nil {
		for _, tab := range a.browser.List([]string{id}) {
			_ = a.BrowserClose(tab.ID)
		}
		a.browser.RemoveNotes(id)
	}
	a.emit("sessions:changed")
	a.emit("bots:changed")
	return nil
}
