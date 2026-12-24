package main

import (
	"path/filepath"
	"sync"

	"qterm/internal/agentcli"
	"qterm/internal/agentusage"
	"qterm/internal/config"
)

// How much of each agent's plan is used: the service keeps a live reading and
// pushes it to every window as it changes.

const (
	eventUsageChanged = "usage:changed"
	usageFile         = "usage-snapshot.json"
)

var usageReader struct {
	once sync.Once
	svc  *agentusage.Service
}

func (a *App) usage() *agentusage.Service {
	usageReader.once.Do(func() {
		file := ""
		if a.store != nil {
			file = filepath.Join(a.store.DataDir(), usageFile)
		}
		usageReader.svc = agentusage.NewService(agentusage.Host{
			Agents: a.usageAgents,
			Visible: func() bool {
				a.windowMu.Lock()
				defer a.windowMu.Unlock()
				return !a.windowHidden
			},
			Emit: func(snap agentusage.Snapshot) { a.emit(eventUsageChanged, snap) },
			File: file,
		}, agentusage.NewMachine(func(key string) string { return agentcli.ShellEnv()(key) }))
	})
	return usageReader.svc
}

// usageAgents are the agents in use whose usage can be read.
func (a *App) usageAgents() []agentusage.AdapterRef {
	var refs []agentusage.AdapterRef
	for _, ad := range agentcli.AgentAdapters() {
		if !agentusage.Reports(ad.ID()) || a.isProviderDisabled(ad.ID()) {
			continue
		}
		path, ok := ad.Available()
		if !ok && !ad.Installed() {
			continue
		}
		refs = append(refs, agentusage.AdapterRef{ID: ad.ID(), Name: ad.Name(), Path: path})
	}
	return refs
}

func (a *App) startUsage() { a.usage().Start() }

func (a *App) stopUsage() {
	if usageReader.svc != nil {
		usageReader.svc.Stop()
	}
}

// usageOnFocus catches up when the app comes back to the front.
func (a *App) usageOnFocus() {
	if !a.shuttingDown && a.ready {
		a.usage().Focused()
	}
}

// usageAfterTurn reads an agent's usage again once a turn of its has ended.
func (a *App) usageAfterTurn(sessionID string) {
	if !a.shuttingDown && a.ready {
		a.usage().TurnEnded(a.sessionAdapter(sessionID))
	}
}

// AgentUsage is the last reading of every agent in use.
func (a *App) AgentUsage() agentusage.Snapshot { return a.usage().State() }

// RefreshAgentUsage asks one agent's provider now, or everyone's for "", and
// returns the new reading.
func (a *App) RefreshAgentUsage(adapterID string) agentusage.Snapshot {
	return a.usage().Refresh(adapterID, true)
}

// SaveLiveUsageShown shows or hides the live usage in the title bar.
func (a *App) SaveLiveUsageShown(shown bool) error {
	if a.store == nil {
		return errAppNotReady()
	}
	return a.store.Update(func(cfg *config.AppConfig) { cfg.HideLiveUsage = !shown })
}
