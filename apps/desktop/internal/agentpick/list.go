package agentpick

import (
	"fmt"
	"slices"
	"strings"
)

// A list the user set for some kind of work: the agent it runs on, then who
// takes over, in order, when that one can't go on.

// Usable leaves out the ones there is no longer an agent for: removed from the
// app or switched off since the list was made.
func Usable(list []Pick, agents []Agent) []Pick {
	var out []Pick
	for _, p := range list {
		if _, ok := agentOf(p.AdapterID, agents); ok {
			out = append(out, p)
		}
	}
	return out
}

// Clean trims a list and keeps each agent once: it can't take over from itself.
func Clean(list []Pick) []Pick {
	var out []Pick
	for _, p := range list {
		p = Pick{AdapterID: strings.TrimSpace(p.AdapterID), Model: strings.TrimSpace(p.Model), Effort: strings.TrimSpace(p.Effort)}
		if p.AdapterID != "" && !slices.ContainsFunc(out, func(o Pick) bool { return o.AdapterID == p.AdapterID }) {
			out = append(out, p)
		}
	}
	return out
}

// FromList is the first on the list that can take work now, or the one asked
// for. Whoever asks picks only among those, each on the model the user gave it.
// The error is written for the agent that asked.
func FromList(list []Pick, asked string, agents []Agent, h *Health) (Pick, error) {
	asked = strings.ToLower(strings.TrimSpace(asked))
	var troubles []string
	named := false
	for _, p := range list {
		agent, _ := agentOf(p.AdapterID, agents)
		if asked != "" && asked != agent.ID && asked != strings.ToLower(agent.Name) {
			continue
		}
		named = true
		problem := h.Problem(agent)
		if problem == "" {
			return p, nil
		}
		troubles = append(troubles, p.AdapterID+": "+problem)
	}
	if !named {
		return Pick{}, fmt.Errorf("The user set this role to run on %s. Pick one of those, or leave the agent out.", strings.Join(inWords(list), ", or "))
	}
	return Pick{}, fmt.Errorf("The user chose what this role runs on, and it can't work now (%s).", strings.Join(troubles, "; "))
}

// Next is who takes over from an agent that can't go on: the first other one on
// the list that can. False when there is none.
func Next(list []Pick, current string, agents []Agent, h *Health) (Pick, bool) {
	others := slices.DeleteFunc(slices.Clone(list), func(p Pick) bool { return p.AdapterID == current })
	next, err := FromList(others, "", agents, h)
	return next, err == nil
}

func agentOf(id string, agents []Agent) (Agent, bool) {
	i := slices.IndexFunc(agents, func(a Agent) bool { return a.ID == id })
	if i < 0 {
		return Agent{}, false
	}
	return agents[i], true
}

func inWords(list []Pick) []string {
	out := make([]string, len(list))
	for i, p := range list {
		out[i] = p.AdapterID
		if p.Model != "" {
			out[i] += " (" + p.Model + ")"
		}
	}
	return out
}
