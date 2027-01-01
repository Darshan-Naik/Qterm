package agentpick

import (
	"cmp"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"qterm/internal/chat"
)

// Pick is an agent to run something under, and what to run it on. An empty
// model or effort follows the agent's own default.
type Pick struct {
	AdapterID string `json:"adapterId"`
	Model     string `json:"model,omitempty"`
	Effort    string `json:"effort,omitempty"`
}

// Agent is one there is to pick from.
type Agent struct {
	ID, Name  string
	Installed bool
	// SignedOut: its CLI says nobody is signed in.
	SignedOut bool
	// Account is which of its accounts work goes to; "" is its own login.
	Account string
	Models  []chat.ModelInfo
	// Guessed: it never ran here, so its models are only a likely list.
	Guessed bool
	// Usage is what is left of its plan; nil when it doesn't say.
	Usage *Usage
}

// Option is an agent as a tool lists it.
type Option struct {
	// Agent is what to pass back to pick it.
	Agent  string        `json:"agent"`
	Name   string        `json:"name"`
	Models []ModelOption `json:"models"`
	// Ready is false when work given to it now would fail; Problem says why.
	Ready   bool   `json:"ready"`
	Problem string `json:"problem,omitempty"`
	Usage   *Usage `json:"usage,omitempty"`
}

// Usage is how much of an agent's plan is left, in words and percentages: what
// the user pays is not for an agent to read.
type Usage struct {
	AsOf   string      `json:"asOf,omitempty"`
	Limits []LimitLeft `json:"limits"`
}

// LimitLeft is one of the plan's limits.
type LimitLeft struct {
	Limit       string `json:"limit"`
	LeftPercent int    `json:"leftPercent"`
	Resets      string `json:"resets,omitempty"`
}

// Moment says when, with the date: a weekly limit can reset on the same weekday
// as today.
func Moment(at time.Time) string { return at.Local().Format("Mon, Jan 2, 3:04 PM") }

// ModelOption is one of an agent's models.
type ModelOption struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	Efforts []string `json:"efforts,omitempty"`
}

// Options lists the agents on this machine, the ones that can take work first.
func Options(agents []Agent, h *Health) []Option {
	out := []Option{}
	for _, a := range agents {
		if !a.Installed {
			continue
		}
		o := Option{Agent: a.ID, Name: a.Name, Models: []ModelOption{}, Problem: h.Problem(a), Usage: a.Usage}
		o.Ready = o.Problem == ""
		for _, m := range a.Models {
			if m.ID != "" {
				o.Models = append(o.Models, ModelOption{ID: m.ID, Label: m.Label, Efforts: m.Efforts})
			}
		}
		out = append(out, o)
	}
	slices.SortStableFunc(out, func(a, b Option) int { return cmp.Compare(rankReady(a), rankReady(b)) })
	return out
}

func rankReady(o Option) int {
	if o.Ready {
		return 0
	}
	return 1
}

// Resolve checks what was asked for against what there is. fallback is the
// agent, and what it runs on, when none is named: a model and effort only mean
// something under the agent they were chosen for, so naming another drops them.
// The error is written for the agent that asked.
func Resolve(asked, fallback Pick, agents []Agent) (Pick, error) {
	name := strings.ToLower(strings.TrimSpace(asked.AdapterID))
	id := fallback.AdapterID
	if name != "" {
		i := slices.IndexFunc(agents, func(a Agent) bool { return a.ID == name || strings.ToLower(a.Name) == name })
		if i < 0 {
			return Pick{}, fmt.Errorf("There is no agent %q to use here. You can pick: %s.", asked.AdapterID, installedIDs(agents))
		}
		if !agents[i].Installed {
			return Pick{}, fmt.Errorf("%q isn't installed on this machine. Pick another (list_agents).", agents[i].ID)
		}
		id = agents[i].ID
	}
	if id == "" {
		return Pick{}, fmt.Errorf("Name an agent. You can pick: %s.", installedIDs(agents))
	}
	agent, _ := agentOf(id, agents)
	out := Pick{AdapterID: id}
	inherits := id == fallback.AdapterID
	if inherits {
		out.Model = fallback.Model
		if asked.Model == "" {
			out.Effort = fallback.Effort
		}
	}
	if asked.Model != "" {
		found, ok := findModel(agent.Models, asked.Model)
		if !ok && len(agent.Models) > 0 && !agent.Guessed {
			return Pick{}, fmt.Errorf("%q has no model %q. It offers: %s.", id, asked.Model, listed(agent.Models, func(m chat.ModelInfo) string { return m.ID }))
		}
		// One that never ran here hasn't said what it offers: it is told, and
		// turns down one it doesn't know.
		out.Model = asked.Model
		if ok {
			out.Model = found.ID
		}
	}
	if asked.Effort == "" {
		return out, nil
	}
	out.Effort = asked.Effort
	at := slices.IndexFunc(agent.Models, func(m chat.ModelInfo) bool { return m.ID == out.Model })
	if at < 0 || agent.Guessed || slices.Contains(agent.Models[at].Efforts, asked.Effort) {
		return out, nil
	}
	if offered := agent.Models[at].Efforts; len(offered) > 0 {
		return Pick{}, fmt.Errorf("That model's effort can be: %s.", strings.Join(offered, ", "))
	}
	return Pick{}, fmt.Errorf("That model has no effort setting.")
}

var notWord = regexp.MustCompile(`[^a-z0-9.]+`)

func words(s string) string {
	return strings.TrimSpace(notWord.ReplaceAllString(strings.ToLower(s), " "))
}

// findModel finds a model by its id or by what it is called: "opus" finds the
// first Opus listed.
func findModel(models []chat.ModelInfo, asked string) (chat.ModelInfo, bool) {
	wanted := words(asked)
	if wanted == "" {
		return chat.ModelInfo{}, false
	}
	for _, fits := range []func(m chat.ModelInfo) bool{
		func(m chat.ModelInfo) bool { return m.ID == asked },
		func(m chat.ModelInfo) bool { return words(m.Label) == wanted || words(m.ID) == wanted },
		func(m chat.ModelInfo) bool {
			return strings.Contains(words(m.Label), wanted) || strings.Contains(words(m.ID), wanted)
		},
	} {
		if i := slices.IndexFunc(models, fits); i >= 0 {
			return models[i], true
		}
	}
	return chat.ModelInfo{}, false
}

func installedIDs(agents []Agent) string {
	return listed(agents, func(a Agent) string {
		if !a.Installed {
			return ""
		}
		return a.ID
	})
}

func listed[T any](list []T, name func(T) string) string {
	var out []string
	for _, v := range list {
		if n := name(v); n != "" {
			out = append(out, n)
		}
	}
	return strings.Join(out, ", ")
}

// ── How much it may do ──

// NoMoreThan is mode, held to limit. Work passed on never gets more leave than
// whoever passed it on has: or a session made to ask first could get round it
// by asking another.
func NoMoreThan(mode, limit string) string {
	mode, limit = chat.NormalizePermissionMode(mode), chat.NormalizePermissionMode(limit)
	if chat.ModeRank(mode) <= chat.ModeRank(limit) {
		return mode
	}
	return limit
}

// ActsAlone reports a mode in which the agent already acts without the user
// saying yes to each step.
func ActsAlone(mode string) bool {
	return chat.ModeRank(mode) >= chat.ModeRank(chat.ModeAuto)
}
