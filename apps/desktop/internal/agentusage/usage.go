// Package agentusage reports token usage, cost estimates, daily history, and
// live rate-limit windows per agent CLI via pluggable Provider implementations.
package agentusage

import (
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Window is one live rate-limit gauge from a CLI usage command or session log.
type Window struct {
	Label       string  `json:"label"`
	UsedPercent float64 `json:"usedPercent"`
	ResetsAt    string  `json:"resetsAt,omitempty"`
	Detail      string  `json:"detail,omitempty"`
	// Kind is empty when the provider doesn't say (per-model pools, balances).
	Kind WindowKind `json:"kind,omitempty"`
	// Scoped limits one model or feature only (Claude's per-model weeks), so
	// it never speaks for the whole plan while an account-wide window exists.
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
	Limits    *Limits     `json:"limits"`
	FirstAt   *int64      `json:"firstAt"`
	LastAt    *int64      `json:"lastAt"`
	// FetchedAt is when this report's limits or scan last succeeded (unix ms).
	FetchedAt int64 `json:"fetchedAt,omitempty"`
}

// AdapterRef is the minimum identity needed to build a report.
type AdapterRef struct {
	ID   string
	Name string
	Path string // binary path when Available
	// Fresh skips throttles and cached live-limit probes (a manual refresh).
	Fresh bool
}

// Provider fills token totals, model breakdowns, daily history, and optional
// live rate-limit windows for one or more adapter IDs.
type Provider interface {
	IDs() []string
	Fill(r *Report, ref AdapterRef)
}

// LimitsReader is an optional Provider extension that reads only live
// rate-limit windows, without rescanning transcripts on disk.
type LimitsReader interface {
	Limits(ref AdapterRef) *Limits
}

var (
	registryMu sync.RWMutex
	registry   = map[string]Provider{}
)

// Register attaches a usage provider to each adapter ID it reports.
func Register(p Provider) {
	if p == nil {
		return
	}
	registryMu.Lock()
	defer registryMu.Unlock()
	for _, raw := range p.IDs() {
		id := strings.ToLower(strings.TrimSpace(raw))
		if id != "" {
			registry[id] = p
		}
	}
}

// Lookup returns the usage provider registered for an adapter ID, if any.
func Lookup(adapterID string) (Provider, bool) {
	id := strings.ToLower(strings.TrimSpace(adapterID))
	registryMu.RLock()
	p, ok := registry[id]
	registryMu.RUnlock()
	return p, ok
}

// Collect builds reports concurrently for the given adapters, skipping plain
// terminal adapters. Reports are sorted by total tokens descending.
func Collect(adapters []AdapterRef) []Report {
	filtered := make([]AdapterRef, 0, len(adapters))
	for _, a := range adapters {
		id := strings.ToLower(strings.TrimSpace(a.ID))
		if id == "" || id == "plain" {
			continue
		}
		filtered = append(filtered, a)
	}
	out := make([]Report, len(filtered))
	var wg sync.WaitGroup
	for i, a := range filtered {
		wg.Add(1)
		go func(idx int, ref AdapterRef) {
			defer wg.Done()
			out[idx] = BuildReport(ref)
		}(i, a)
	}
	wg.Wait()
	SortReports(out)
	return out
}

// BuildReport runs one adapter's provider (transcript scan plus live limits).
func BuildReport(ref AdapterRef) Report {
	r := Report{
		AdapterID: ref.ID,
		Name:      ref.Name,
		ByModel:   []ModelStat{},
		Daily:     []DayStat{},
	}
	if provider, ok := Lookup(ref.ID); ok {
		provider.Fill(&r, ref)
	}
	finalizeReport(&r)
	return r
}

// ReadLimits reads only live limits for an adapter whose provider supports it.
func ReadLimits(ref AdapterRef) (*Limits, bool) {
	provider, ok := Lookup(ref.ID)
	if !ok {
		return nil, false
	}
	lr, ok := provider.(LimitsReader)
	if !ok {
		return nil, false
	}
	return lr.Limits(ref), true
}

// HasLimitsReader reports whether the adapter's provider can read limits alone.
func HasLimitsReader(adapterID string) bool {
	provider, ok := Lookup(adapterID)
	if !ok {
		return false
	}
	_, ok = provider.(LimitsReader)
	return ok
}

// SortReports orders by total tokens, then reports with limits, then name.
func SortReports(out []Report) {
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Totals.TotalTokens != out[j].Totals.TotalTokens {
			return out[i].Totals.TotalTokens > out[j].Totals.TotalTokens
		}
		hasI := out[i].Limits != nil && len(out[i].Limits.Windows) > 0
		hasJ := out[j].Limits != nil && len(out[j].Limits.Windows) > 0
		if hasI != hasJ {
			return hasI
		}
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
}

func finalizeReport(r *Report) {
	for i := range r.ByModel {
		m := &r.ByModel[i]
		if m.CostUSD == nil {
			// A provider that reports its own spend keeps it.
			m.CostUSD = estimateCostUSD(m.Model, m.InputTokens, m.OutputTokens, m.CacheReadTokens, m.CacheCreationTokens)
		}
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

// CollectFresh clears the live-limit TTL cache before collecting usage reports.
func CollectFresh(adapters []AdapterRef) []Report {
	ResetLiveLimitsCache()
	return Collect(adapters)
}

func userHomeDir() (string, error) {
	return os.UserHomeDir()
}

// ── Shared helpers ──────────────────────────────────────────────────────────

func runCommandWithTimeout(bin string, args []string, timeout time.Duration) ([]byte, bool) {
	cmd := exec.Command(bin, args...)
	cmd.Env = os.Environ()
	done := make(chan struct{})
	var out []byte
	var err error
	go func() {
		out, err = cmd.CombinedOutput()
		close(done)
	}()
	select {
	case <-done:
		return out, err == nil || len(out) > 0
	case <-time.After(timeout):
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		<-done
		return nil, false
	}
}

func formatResetAny(raw any, eventTsMs int64) string {
	if raw == nil {
		return ""
	}
	var ms int64
	switch v := raw.(type) {
	case float64:
		if v == 0 || math.IsNaN(v) || math.IsInf(v, 0) {
			return ""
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
			return ""
		}
		if n, err := strconv.ParseFloat(s, 64); err == nil {
			return formatResetAny(n, eventTsMs)
		}
		if ts := parseTS(s); ts > 0 {
			ms = ts
		} else {
			return s
		}
	default:
		return ""
	}
	t := time.UnixMilli(ms).Local()
	if time.Until(t) > 48*time.Hour {
		return t.Format("Jan 2")
	}
	return t.Format("Mon 3:04 PM")
}

func listJSONL(root string) []string {
	var out []string
	_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil || d == nil {
			return nil
		}
		if !d.IsDir() && strings.HasSuffix(d.Name(), ".jsonl") {
			out = append(out, path)
		}
		return nil
	})
	return out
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
