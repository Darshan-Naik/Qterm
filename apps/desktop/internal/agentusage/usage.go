// Package agentusage reports token usage, cost estimates, daily history, and
// live rate-limit windows per agent CLI. Each agent is a Source (source.go);
// Service keeps the last reading of every one and refreshes it.
package agentusage

import (
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
)

// Window is one live rate-limit gauge from a CLI usage command or session log.
type Window struct {
	Label       string  `json:"label"`
	UsedPercent float64 `json:"usedPercent"`
	ResetsAt    string  `json:"resetsAt,omitempty"`
	// ResetsAtMs is the same as a moment (unix milliseconds), where the
	// provider gives one.
	ResetsAtMs int64  `json:"resetsAtMs,omitempty"`
	Detail     string `json:"detail,omitempty"`
	// Kind is what the window measures (session, daily, weekly, monthly,
	// extra); empty when the provider doesn't say.
	Kind string `json:"kind,omitempty"`
	// Scoped: it limits one model or feature, so it never speaks for the plan
	// while a window for the whole account exists.
	Scoped bool `json:"scoped,omitempty"`
}

// Limits is a set of live or recent rate-limit windows.
type Limits struct {
	Windows []Window `json:"windows"`
	Source  string   `json:"source"`
	Note    string   `json:"note,omitempty"`
}

// ModelStat is a per-model rollup.
type ModelStat struct {
	Model               string   `json:"model"`
	InputTokens         int64    `json:"inputTokens"`
	OutputTokens        int64    `json:"outputTokens"`
	CacheReadTokens     int64    `json:"cacheReadTokens"`
	CacheCreationTokens int64    `json:"cacheCreationTokens"`
	TotalTokens         int64    `json:"totalTokens"`
	CostUSD             *float64 `json:"costUsd"`
}

// DayStat is one local calendar day's total.
type DayStat struct {
	Date        string `json:"date"`
	TotalTokens int64  `json:"totalTokens"`
}

// Totals aggregates tokens and estimated cost across sessions.
type Totals struct {
	InputTokens         int64    `json:"inputTokens"`
	OutputTokens        int64    `json:"outputTokens"`
	CacheReadTokens     int64    `json:"cacheReadTokens"`
	CacheCreationTokens int64    `json:"cacheCreationTokens"`
	TotalTokens         int64    `json:"totalTokens"`
	CostUSD             *float64 `json:"costUsd"`
	Sessions            int      `json:"sessions"`
}

// Report is one adapter's usage, tagged for the UI.
type Report struct {
	AdapterID string      `json:"adapterId"`
	Name      string      `json:"name"`
	Totals    Totals      `json:"totals"`
	ByModel   []ModelStat `json:"byModel"`
	Daily     []DayStat   `json:"daily"`
	// AccountID is whose the limits are: the account new work goes to. The
	// tokens are everything the agent did here, on any account.
	AccountID string  `json:"accountId,omitempty"`
	Limits    *Limits `json:"limits"`
	FirstAt   *int64  `json:"firstAt"`
	LastAt    *int64  `json:"lastAt"`
	// FetchedAt is when this was last read, in unix milliseconds.
	FetchedAt int64 `json:"fetchedAt,omitempty"`
}

// AdapterRef is the minimum identity needed to build a report.
type AdapterRef struct {
	ID   string
	Name string
	Path string // binary path when Available
	// Account is the one work goes to unless said otherwise; "" is the CLI's
	// own login.
	Account string
	// Env has the CLI run on that account.
	Env core.EnvChange
	// Others are the further accounts it is signed in to.
	Others []AccountRef
}

// AccountRef is one more account of an agent's.
type AccountRef struct {
	ID  string
	Env core.EnvChange
}

// AccountLimits is how much of one account's plan is used.
type AccountLimits struct {
	AdapterID string  `json:"adapterId"`
	AccountID string  `json:"accountId"`
	Limits    *Limits `json:"limits"`
	FetchedAt int64   `json:"fetchedAt,omitempty"`
}

func finalizeReport(r *Report) {
	for i := range r.ByModel {
		m := &r.ByModel[i]
		if m.CostUSD != nil {
			continue // the agent said what it cost
		}
		m.CostUSD = estimateCostUSD(m.Model, m.InputTokens, m.OutputTokens, m.CacheReadTokens, m.CacheCreationTokens)
	}
	sort.SliceStable(r.ByModel, func(i, j int) bool {
		if r.ByModel[i].TotalTokens != r.ByModel[j].TotalTokens {
			return r.ByModel[i].TotalTokens > r.ByModel[j].TotalTokens
		}
		return r.ByModel[i].Model < r.ByModel[j].Model
	})
	r.Totals.CostUSD = sumCostUSD(r.ByModel)
	sortDayStats(r.Daily)
	if len(r.Daily) > 30 {
		r.Daily = r.Daily[len(r.Daily)-30:]
	}
}

// sortReports puts the agents used most first.
func sortReports(list []Report) {
	sort.SliceStable(list, func(i, j int) bool {
		if a, b := list[i].Totals.TotalTokens, list[j].Totals.TotalTokens; a != b {
			return a > b
		}
		if a, b := list[i].Limits != nil, list[j].Limits != nil; a != b {
			return a
		}
		return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name)
	})
}

// ── Shared helpers ──────────────────────────────────────────────────────────

// resetTime is when a window resets: as it is shown, and as a moment when the
// provider gave one.
type resetTime struct {
	label string
	ms    int64
}

func (w Window) resets(at resetTime) Window {
	w.ResetsAt, w.ResetsAtMs = at.label, at.ms
	return w
}

func readReset(raw any, eventTsMs int64) resetTime {
	if raw == nil {
		return resetTime{}
	}
	var ms int64
	switch v := raw.(type) {
	case float64:
		if v == 0 || math.IsNaN(v) || math.IsInf(v, 0) {
			return resetTime{}
		}
		if v > 1e12 {
			ms = int64(v)
		} else if v > 1e9 {
			ms = int64(v * 1000)
		} else {
			base := eventTsMs
			if base == 0 {
				base = time.Now().UnixMilli()
			}
			ms = base + int64(v*1000)
		}
	case string:
		s := strings.TrimSpace(v)
		if s == "" {
			return resetTime{}
		}
		if n, err := strconv.ParseFloat(s, 64); err == nil {
			return readReset(n, eventTsMs)
		}
		if ts := parseTS(s); ts > 0 {
			ms = ts
		} else {
			return resetTime{label: s}
		}
	default:
		return resetTime{}
	}
	t := time.UnixMilli(ms).Local()
	if time.Until(t) > 48*time.Hour {
		return resetTime{label: t.Format("Jan 2"), ms: ms}
	}
	return resetTime{label: t.Format("Mon 3:04 PM"), ms: ms}
}

func listJSONL(root string) []string {
	return listFiles(root, func(name string) bool { return strings.HasSuffix(name, ".jsonl") })
}

func parseTS(s string) int64 {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0
	}
	if t, err := time.Parse(time.RFC3339Nano, s); err == nil {
		return t.UnixMilli()
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t.UnixMilli()
	}
	return 0
}

func sortDayStats(days []DayStat) {
	sort.Slice(days, func(i, j int) bool {
		return days[i].Date < days[j].Date
	})
}

func clampPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}
