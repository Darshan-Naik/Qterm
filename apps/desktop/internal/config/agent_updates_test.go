package config

import "testing"

func TestAgentUpdateDefaults(t *testing.T) {
	var cfg AppConfig
	if !ProviderUpdateChecksEnabled(cfg) || ProviderAutoUpdateEnabled(cfg) {
		t.Fatal("defaults: checks on, background updates off")
	}
	before := cfg
	EditAgentUpdates(&cfg, func(u *AgentUpdates) { u.AutoUpdateProviders = true })
	if !ProviderAutoUpdateEnabled(cfg) || before.AgentUpdates != nil {
		t.Fatal("edit didn't apply, or changed the earlier copy")
	}
	off := false
	shared := cfg.AgentUpdates
	EditAgentUpdates(&cfg, func(u *AgentUpdates) { u.CheckProviders = &off })
	if ProviderAutoUpdateEnabled(cfg) || ProviderUpdateChecksEnabled(cfg) {
		t.Fatal("checks off still updates in the background")
	}
	if shared.CheckProviders != nil {
		t.Fatal("edited the shared value in place")
	}
}
