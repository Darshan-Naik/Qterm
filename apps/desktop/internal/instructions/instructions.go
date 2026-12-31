// Package instructions resolves standing agent instructions from settings.
package instructions

import "strings"

// Spec is what the user wrote for every agent and for one agent.
type Spec struct {
	Shared  string            `json:"shared,omitempty"`
	ByAgent map[string]string `json:"byAgent,omitempty"`
}

// Set replaces what one agent is told, or every agent when adapterID is empty.
func (s *Spec) Set(adapterID, text string) {
	if adapterID == "" {
		s.Shared = text
		return
	}
	if s.ByAgent == nil {
		s.ByAgent = map[string]string{}
	}
	s.ByAgent[adapterID] = text
}

// Resolve joins shared + per-agent text for a session. Empty when nothing is set.
func Resolve(spec Spec, adapterID string) string {
	parts := make([]string, 0, 2)
	if t := strings.TrimSpace(spec.Shared); t != "" {
		parts = append(parts, t)
	}
	if adapterID != "" {
		if t := strings.TrimSpace(spec.ByAgent[adapterID]); t != "" {
			parts = append(parts, t)
		}
	}
	return strings.Join(parts, "\n\n")
}

// Sanitize drops blank keys and trims values.
func Sanitize(spec Spec) Spec {
	out := Spec{}
	if t := strings.TrimSpace(spec.Shared); t != "" {
		out.Shared = t
	}
	if len(spec.ByAgent) == 0 {
		return out
	}
	out.ByAgent = make(map[string]string, len(spec.ByAgent))
	for id, text := range spec.ByAgent {
		id = strings.TrimSpace(id)
		text = strings.TrimSpace(text)
		if id == "" || text == "" {
			continue
		}
		out.ByAgent[id] = text
	}
	if len(out.ByAgent) == 0 {
		out.ByAgent = nil
	}
	return out
}

// WrapPrompt prepends standing instructions to a first user prompt for chat delivery.
func WrapPrompt(instructions, prompt string) string {
	instructions = strings.TrimSpace(instructions)
	prompt = strings.TrimSpace(prompt)
	if instructions == "" {
		return prompt
	}
	return "Standing instructions for this conversation:\n" + instructions + "\n\n---\n\n" + prompt
}
