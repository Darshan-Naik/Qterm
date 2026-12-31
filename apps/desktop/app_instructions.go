package main

import (
	"qterm/internal/config"
	"qterm/internal/instructions"
)

// GetAgentInstructions returns standing agent instructions from settings.
func (a *App) GetAgentInstructions() config.AgentInstructions {
	if a.store == nil {
		return config.AgentInstructions{}
	}
	cfg := a.store.Get()
	if cfg.AgentInstructions == nil {
		return config.AgentInstructions{}
	}
	return *cfg.AgentInstructions
}

// SaveAgentInstructions persists standing agent instructions.
func (a *App) SaveAgentInstructions(spec config.AgentInstructions) error {
	if a.store == nil {
		return errAppNotReady()
	}
	clean := instructions.Sanitize(instructions.Spec{
		Shared:  spec.Shared,
		ByAgent: spec.ByAgent,
	})
	return a.updateSetting(func(cfg *config.AppConfig) {
		if clean.Shared == "" && len(clean.ByAgent) == 0 {
			cfg.AgentInstructions = nil
			return
		}
		cfg.AgentInstructions = &config.AgentInstructions{
			Shared:  clean.Shared,
			ByAgent: clean.ByAgent,
		}
	})
}

// ResolveAgentInstructions returns the text a new session of adapterID should get.
func (a *App) ResolveAgentInstructions(adapterID string) string {
	spec := a.GetAgentInstructions()
	return instructions.Resolve(instructions.Spec{
		Shared:  spec.Shared,
		ByAgent: spec.ByAgent,
	}, adapterID)
}

func errAppNotReady() error {
	return errf("App is not ready.")
}

type plainError string

func (e plainError) Error() string { return string(e) }

func errf(msg string) error { return plainError(msg) }
