package main

import (
	"path/filepath"

	"qterm/internal/agentcli"
	"qterm/internal/agentusage"
	"qterm/internal/config"
)

const eventAgentUsageChanged = "agent-usage:changed"

func (a *App) usageAdapterRefs() []agentusage.AdapterRef {
	if a == nil || a.store == nil {
		return nil
	}
	refs := make([]agentusage.AdapterRef, 0, 8)
	for _, info := range agentcli.ListCLIs(a.store.DataDir()) {
		if info.ID == "plain" || (!info.Installed && !info.Available) || a.isProviderDisabled(info.ID) {
			continue
		}
		refs = append(refs, agentusage.AdapterRef{
			ID:   info.ID,
			Name: info.Name,
			Path: info.Path,
		})
	}
	return refs
}

// startLiveUsage begins the background usage service: a warm start from the
// last snapshot, then polling, credential watching and turn-end reads.
func (a *App) startLiveUsage() {
	if a.store == nil || a.liveUsage != nil {
		return
	}
	a.liveUsage = agentusage.NewLive(agentusage.LiveHooks{
		Adapters: a.usageAdapterRefs,
		Emit: func(s agentusage.Snapshot) {
			if !a.shuttingDown {
				a.emit(eventAgentUsageChanged, s)
			}
		},
		Visible: func() bool {
			a.windowMu.Lock()
			defer a.windowMu.Unlock()
			return !a.windowHidden
		},
		SnapshotPath: filepath.Join(a.store.DataDir(), "usage-snapshot.json"),
	})
	a.liveUsage.Start()
}

func (a *App) stopLiveUsage() {
	if a.liveUsage != nil {
		a.liveUsage.Stop()
	}
}

// usageTurnEnded reads an agent's usage again shortly after its turn ends.
func (a *App) usageTurnEnded(sessionID string) {
	if a.liveUsage == nil || sessionID == "" {
		return
	}
	a.liveUsage.OnTurnEnd(a.sessionAdapter(sessionID))
}

// usageProvidersChanged drops switched-off providers and reads new ones.
func (a *App) usageProvidersChanged() {
	if a.liveUsage != nil {
		a.liveUsage.Kick()
	}
}

func (a *App) usageOnFocus() {
	if a.liveUsage != nil {
		a.liveUsage.OnFocus()
	}
}

// ListAgentUsage returns token usage and live limits per connected agent,
// from the live snapshot (read first when there is none yet).
func (a *App) ListAgentUsage() []agentusage.Report {
	if a.liveUsage == nil {
		return agentusage.Collect(a.usageAdapterRefs())
	}
	return a.liveUsage.Reports()
}

// RefreshAgentUsage reads every provider again, skipping throttles.
func (a *App) RefreshAgentUsage() []agentusage.Report {
	if a.liveUsage == nil {
		return agentusage.CollectFresh(a.usageAdapterRefs())
	}
	return a.liveUsage.Refresh(agentusage.RefreshOptions{Fresh: true}).Reports
}

// AgentUsageSnapshot is the last live usage reading, without waiting.
func (a *App) AgentUsageSnapshot() agentusage.Snapshot {
	if a.liveUsage == nil {
		return agentusage.Snapshot{Reports: []agentusage.Report{}, SyncingAdapterIDs: []string{}}
	}
	return a.liveUsage.State()
}

// SyncAgentUsage refreshes live usage (one provider or all) and returns the
// snapshot after. Progress is also pushed as agent-usage:changed.
func (a *App) SyncAgentUsage(opts agentusage.RefreshOptions) agentusage.Snapshot {
	if a.liveUsage == nil {
		return a.AgentUsageSnapshot()
	}
	return a.liveUsage.Refresh(opts)
}

// SaveShowLiveUsage shows or hides the live usage pill in the title bar.
func (a *App) SaveShowLiveUsage(on bool) error {
	if a.store == nil {
		return errAppNotReady()
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		if on == config.DefaultShowLiveUsage {
			cfg.ShowLiveUsage = nil
			return
		}
		cfg.ShowLiveUsage = boolPtr(on)
	})
}
