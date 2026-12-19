package config

// Defaults for keeping agent CLIs current.
const (
	DefaultCheckProviderUpdates = true
	DefaultAutoUpdateProviders  = false
)

// AgentUpdates are the user's choices for updating agent CLIs.
type AgentUpdates struct {
	// CheckProviders: nil means DefaultCheckProviderUpdates.
	CheckProviders *bool `json:"checkProviders,omitempty"`
	// AutoUpdateProviders updates agent CLIs in the background.
	AutoUpdateProviders bool `json:"autoUpdateProviders,omitempty"`
	// RefreshMarketplaces refreshes agent plugin marketplaces in the background.
	RefreshMarketplaces bool `json:"refreshMarketplaces,omitempty"`
	// UpdatePlugins installs newer agent plugin versions in the background.
	UpdatePlugins bool `json:"updatePlugins,omitempty"`
	// ProvidersOnLaunch runs pending agent CLI updates on the next launch,
	// set when the app restarts into an update.
	ProvidersOnLaunch bool `json:"providersOnLaunch,omitempty"`
}

// ProviderUpdateChecksEnabled reports whether agent CLIs are checked for updates.
func ProviderUpdateChecksEnabled(cfg AppConfig) bool {
	if cfg.AgentUpdates == nil {
		return DefaultCheckProviderUpdates
	}
	return BoolOr(cfg.AgentUpdates.CheckProviders, DefaultCheckProviderUpdates)
}

// ProviderAutoUpdateEnabled reports whether agent CLIs update in the background.
func ProviderAutoUpdateEnabled(cfg AppConfig) bool {
	return ProviderUpdateChecksEnabled(cfg) && cfg.AgentUpdates != nil && cfg.AgentUpdates.AutoUpdateProviders
}

// EditAgentUpdates changes a copy of cfg's AgentUpdates and swaps it in, so
// configs already handed out by Store.Get never change under their readers.
func EditAgentUpdates(cfg *AppConfig, fn func(u *AgentUpdates)) {
	next := AgentUpdates{}
	if cfg.AgentUpdates != nil {
		next = *cfg.AgentUpdates
	}
	fn(&next)
	cfg.AgentUpdates = &next
}
