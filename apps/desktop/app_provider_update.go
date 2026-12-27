package main

import (
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/agentupdate"
	"qterm/internal/config"
)

// Keeping each agent's own CLI current: Settings › Updates lists every
// provider's version and runs its update; the service checks every few hours
// and, when the user opts in, updates in the background.

const (
	eventProviderUpdates = "providers:update-changed"
	// How long a restart into an app update gives the providers' own updates,
	// and then one that's mid-write.
	providerUpdateQuitWait   = 2 * time.Minute
	providerUpdateFinishWait = 30 * time.Second
)

// ProviderUpdate is one agent CLI's version and update state.
type ProviderUpdate = agentupdate.Snapshot

// ProviderUpdateSettings are the user's choices for agent CLI updates.
type ProviderUpdateSettings struct {
	CheckProviders      bool `json:"checkProviders"`
	AutoUpdateProviders bool `json:"autoUpdateProviders"`
}

// ProviderUpdateState is everything Settings › Updates shows for providers.
type ProviderUpdateState struct {
	Settings  ProviderUpdateSettings `json:"settings"`
	Providers []ProviderUpdate       `json:"providers"`
}

var providerUpdater struct {
	once sync.Once
	svc  *agentupdate.Service
}

func (a *App) providerUpdates() *agentupdate.Service {
	providerUpdater.once.Do(func() {
		providerUpdater.svc = agentupdate.New(agentupdate.Host{
			Adapters: updatableAdapters,
			Enabled:  func(id string) bool { return !a.isProviderDisabled(id) },
			ChecksOn: func() bool { return a.store != nil && config.ProviderUpdateChecksEnabled(a.store.Get()) },
			AutoOn:   func() bool { return a.store != nil && config.ProviderAutoUpdateEnabled(a.store.Get()) },
			Working:  a.activity.AnyAtWork,
			Emit:     func(list []agentupdate.Snapshot) { a.emit(eventProviderUpdates, list) },
		})
	})
	return providerUpdater.svc
}

// updatableAdapters are the agents whose CLI versions are tracked: opt-in
// agents only once installed, so the long tail doesn't fill the list.
func updatableAdapters() []core.Adapter {
	all := agentcli.AgentAdapters()
	out := make([]core.Adapter, 0, len(all))
	for _, ad := range all {
		if agentcli.IsOptIn(ad.ID()) && !ad.Installed() {
			continue
		}
		out = append(out, ad)
	}
	return out
}

// startProviderUpdates begins the schedule, finishing provider updates a
// restart into an app update left pending.
func (a *App) startProviderUpdates() {
	if a.store == nil {
		return
	}
	pending := false
	if u := a.store.Get().AgentUpdates; u != nil && u.ProvidersOnLaunch {
		pending = true
		_ = a.store.Update(func(cfg *config.AppConfig) {
			config.EditAgentUpdates(cfg, func(u *config.AgentUpdates) { u.ProvidersOnLaunch = false })
		})
	}
	a.providerUpdates().Start(pending)
}

func (a *App) stopProviderUpdates() {
	if providerUpdater.svc != nil {
		providerUpdater.svc.Stop()
	}
}

// updateProvidersBeforeRestart runs the provider updates that are waiting, so
// one restart brings everything current. Whatever isn't done in time is left
// for the next launch: agents never hold the app's own update up.
func (a *App) updateProvidersBeforeRestart() {
	done := make(chan struct{})
	go func() {
		defer close(done)
		if a.providerUpdates().HasUpdatable() {
			a.providerUpdates().UpdateAll()
		}
	}()
	select {
	case <-done:
	case <-time.After(providerUpdateQuitWait):
	}
	a.providerUpdates().WaitForUpdates(providerUpdateFinishWait)
	a.leaveProviderUpdatesForLaunch()
}

// leaveProviderUpdatesForLaunch has the next launch run the provider updates
// still waiting.
func (a *App) leaveProviderUpdatesForLaunch() {
	if a.store == nil || !a.providerUpdates().HasUpdatable() {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		config.EditAgentUpdates(cfg, func(u *config.AgentUpdates) { u.ProvidersOnLaunch = true })
	})
}

func (a *App) providerUpdateSettings() ProviderUpdateSettings {
	if a.store == nil {
		return ProviderUpdateSettings{CheckProviders: config.DefaultCheckProviderUpdates}
	}
	cfg := a.store.Get()
	return ProviderUpdateSettings{
		CheckProviders:      config.ProviderUpdateChecksEnabled(cfg),
		AutoUpdateProviders: config.ProviderAutoUpdateEnabled(cfg),
	}
}

// ProviderUpdates returns the settings and every provider's last known state.
func (a *App) ProviderUpdates() ProviderUpdateState {
	return ProviderUpdateState{Settings: a.providerUpdateSettings(), Providers: a.providerUpdates().State()}
}

// CheckProviderUpdates checks one provider (adapterID) or all (""). fresh
// skips cached answers, for an explicit click.
func (a *App) CheckProviderUpdates(adapterID string, fresh bool) []ProviderUpdate {
	return a.providerUpdates().Check(adapterID, fresh)
}

// RunProviderUpdate updates one provider's CLI and returns its state after.
func (a *App) RunProviderUpdate(adapterID string) ProviderUpdate {
	after := a.providerUpdates().Update(adapterID)
	// A newer CLI may take hooks it was connected without. Others wait for the
	// next launch.
	go a.upgradeOutdatedAgentCLIs(nil)
	return after
}

// RunAllProviderUpdates updates every enabled provider that is behind.
func (a *App) RunAllProviderUpdates() []ProviderUpdate {
	return a.providerUpdates().UpdateAll()
}

// SetProviderReleaseChannel picks the release channel a provider's own
// updater follows (Claude Code: stable or latest).
func (a *App) SetProviderReleaseChannel(adapterID, channel string) (ProviderUpdate, error) {
	return a.providerUpdates().SetChannel(adapterID, channel)
}

// SaveProviderUpdateSettings stores the provider update switches.
func (a *App) SaveProviderUpdateSettings(settings ProviderUpdateSettings) (ProviderUpdateSettings, error) {
	if a.store == nil {
		return a.providerUpdateSettings(), nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		config.EditAgentUpdates(cfg, func(u *config.AgentUpdates) {
			on := settings.CheckProviders
			u.CheckProviders = &on
			u.AutoUpdateProviders = settings.CheckProviders && settings.AutoUpdateProviders
		})
	})
	a.providerUpdates().Kick()
	return a.providerUpdateSettings(), err
}
