package main

import (
	"sync"

	"qterm/internal/agentcli"
	"qterm/internal/agentupdate"
	"qterm/internal/config"
)

// Agent plugin updates: a newer version on each plugin row, and the two
// background switches in Settings › Updates.

const eventPluginsAutoUpdated = "agent-tools:auto-updated"

// PluginAutoUpdateSettings are the background switches for agent plugins.
type PluginAutoUpdateSettings struct {
	RefreshMarketplaces bool `json:"refreshMarketplaces"`
	UpdatePlugins       bool `json:"updatePlugins"`
}

var pluginUpkeep struct {
	once sync.Once
	p    *agentupdate.Plugins
}

func (a *App) agentPlugins() *agentupdate.Plugins {
	pluginUpkeep.once.Do(func() {
		pluginUpkeep.p = agentupdate.NewPlugins(agentupdate.PluginHost{
			Adapters: agentcli.AgentAdapters,
			Usable: func(id string) bool {
				ad, ok := agentcli.Find(id)
				if !ok || a.isProviderDisabled(id) || !ad.Installed() {
					return false
				}
				_, present := ad.Available()
				return present
			},
			Settings: func() (bool, bool) {
				s := a.pluginAutoUpdateSettings()
				return s.RefreshMarketplaces, s.UpdatePlugins
			},
			UpdatePlugin: func(id, ref string) error {
				return agentcli.UpdateTool(id, agentcli.ToolKind("plugin"), ref)
			},
			Emit: func(r []agentupdate.PluginsAutoUpdated) { a.emit(eventPluginsAutoUpdated, r) },
		})
	})
	return pluginUpkeep.p
}

func (a *App) startPluginUpkeep() { a.agentPlugins().Start() }

func (a *App) stopPluginUpkeep() {
	if pluginUpkeep.p != nil {
		pluginUpkeep.p.Stop()
	}
}

func (a *App) pluginAutoUpdateSettings() PluginAutoUpdateSettings {
	if a.store == nil {
		return PluginAutoUpdateSettings{}
	}
	u := a.store.Get().AgentUpdates
	if u == nil {
		return PluginAutoUpdateSettings{}
	}
	return PluginAutoUpdateSettings{RefreshMarketplaces: u.RefreshMarketplaces, UpdatePlugins: u.UpdatePlugins}
}

// CheckAgentPluginUpdates lists newer versions of a provider's installed
// plugins (nil when it can't tell). fresh skips the answer from the last
// few minutes.
func (a *App) CheckAgentPluginUpdates(cliID string, fresh bool) ([]agentcli.PluginUpdate, error) {
	if !a.agentPlugins().Supported(cliID) {
		return nil, nil
	}
	return a.agentPlugins().Check(cliID, fresh)
}

// PluginAutoUpdate returns the background switches for agent plugins.
func (a *App) PluginAutoUpdate() PluginAutoUpdateSettings {
	return a.pluginAutoUpdateSettings()
}

// SavePluginAutoUpdate stores the switches and runs a pass soon when one is on.
func (a *App) SavePluginAutoUpdate(settings PluginAutoUpdateSettings) (PluginAutoUpdateSettings, error) {
	if a.store == nil {
		return settings, nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		config.EditAgentUpdates(cfg, func(u *config.AgentUpdates) {
			u.RefreshMarketplaces = settings.RefreshMarketplaces
			u.UpdatePlugins = settings.UpdatePlugins
		})
	})
	if settings.RefreshMarketplaces || settings.UpdatePlugins {
		a.agentPlugins().Kick()
	}
	return a.pluginAutoUpdateSettings(), err
}
