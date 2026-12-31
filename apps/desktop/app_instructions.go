package main

import (
	"maps"
	"strings"

	"qterm/internal/config"
	"qterm/internal/fsx"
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

// SaveInstruction saves what one agent is always told, or every agent when
// adapterID is empty, edited from was. Refused, like a file changed on disk, when
// an agent wrote another meanwhile.
func (a *App) SaveInstruction(adapterID, text, was string) fsx.WriteResult {
	if a.store == nil {
		return fsx.WriteResult{Error: errAppNotReady().Error()}
	}
	text = strings.TrimSpace(text)
	changed := false
	err := a.editInstructions(func(spec *instructions.Spec) {
		now := spec.Shared
		if adapterID != "" {
			now = spec.ByAgent[adapterID]
		}
		if changed = now != was && now != text; !changed {
			spec.Set(adapterID, text)
		}
	})
	if err != nil {
		return fsx.WriteResult{Error: err.Error()}
	}
	if changed {
		return fsx.WriteResult{Reason: fsx.ReasonChanged, Error: "The instructions were changed meanwhile."}
	}
	return fsx.WriteResult{OK: true, Version: text}
}

func (a *App) editInstructions(edit func(*instructions.Spec)) error {
	return a.updateSetting(func(cfg *config.AppConfig) {
		spec := instructions.Spec{}
		if saved := cfg.AgentInstructions; saved != nil {
			spec = instructions.Spec{Shared: saved.Shared, ByAgent: maps.Clone(saved.ByAgent)}
		}
		edit(&spec)
		clean := instructions.Sanitize(spec)
		if clean.Shared == "" && len(clean.ByAgent) == 0 {
			cfg.AgentInstructions = nil
			return
		}
		cfg.AgentInstructions = &config.AgentInstructions{Shared: clean.Shared, ByAgent: clean.ByAgent}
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
