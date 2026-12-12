// Package agentusage reports token usage, cost estimates, daily history, and
// live rate-limit windows per agent CLI.
package agentusage

import (
	"bufio"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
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
}

// AdapterRef is the minimum identity needed to build a report.
type AdapterRef struct {
	ID   string
	Name string
	Path string // binary path when Available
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
			r := Report{
				AdapterID: ref.ID,
				Name:      ref.Name,
				ByModel:   []ModelStat{},
				Daily:     []DayStat{},
			}
			switch strings.ToLower(strings.TrimSpace(ref.ID)) {
			case "claude":
				fillClaude(&r, ref.Path)
			case "codex":
				fillCodex(&r)
			case "agy", "antigravity":
				fillAntigravity(&r, ref.Path)
			}
			finalizeReport(&r)
			out[idx] = r
		}(i, a)
	}
	wg.Wait()
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Totals.TotalTokens != out[j].Totals.TotalTokens {
			return out[i].Totals.TotalTokens > out[j].Totals.TotalTokens
		}
		hasI := out[i].Limits != nil
		hasJ := out[j].Limits != nil
		if hasI != hasJ {
			return hasI
		}
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

func finalizeReport(r *Report) {
	for i := range r.ByModel {
		m := &r.ByModel[i]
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

// ── Claude Code ─────────────────────────────────────────────────────────────

func fillClaude(r *Report, bin string) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	root := filepath.Join(home, ".claude", "projects")
	if bin == "" {
		if p, err := exec.LookPath("claude"); err == nil {
			bin = p
		}
	}
	var limits *Limits
	var wg sync.WaitGroup
	if bin != "" {
		wg.Add(1)
		go func() {
			defer wg.Done()
			limits = fetchClaudeUsageLimits(bin)
		}()
	}
	scanTranscripts(r, root)
	wg.Wait()
	r.Limits = limits
}

type usageBlock struct {
	InputTokens         int64 `json:"input_tokens"`
	OutputTokens        int64 `json:"output_tokens"`
	CacheReadTokens     int64 `json:"cache_read_input_tokens"`
	CacheCreationTokens int64 `json:"cache_creation_input_tokens"`
}

type assistantLine struct {
	Type      string `json:"type"`
	Timestamp string `json:"timestamp"`
	Message   *struct {
		ID    string      `json:"id"`
		Model string      `json:"model"`
		Usage *usageBlock `json:"usage"`
	} `json:"message"`
	RequestID string `json:"requestId"`
}

func scanTranscripts(r *Report, root string) {
	files := listJSONL(root)
	seen := map[string]struct{}{}
	models := map[string]*ModelStat{}
	days := map[string]int64{}
	var first, last int64
	sessions := map[string]struct{}{}

	for _, file := range files {
		f, err := os.Open(file)
		if err != nil {
			continue
		}
		contributed := false
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			line := sc.Bytes()
			if len(line) == 0 || !strings.Contains(string(line), `"assistant"`) {
				continue
			}
			var row assistantLine
			if json.Unmarshal(line, &row) != nil || row.Type != "assistant" || row.Message == nil || row.Message.Usage == nil {
				continue
			}
			key := row.Message.ID + ":" + row.RequestID
			if key == ":" {
				key = string(line)
			}
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			u := row.Message.Usage
			total := u.InputTokens + u.OutputTokens + u.CacheReadTokens + u.CacheCreationTokens
			if total == 0 {
				continue
			}
			contributed = true
			model := strings.TrimSpace(row.Message.Model)
			if model == "" {
				model = "unknown"
			}
			m := models[model]
			if m == nil {
				m = &ModelStat{Model: model}
				models[model] = m
			}
			m.InputTokens += u.InputTokens
			m.OutputTokens += u.OutputTokens
			m.CacheReadTokens += u.CacheReadTokens
			m.CacheCreationTokens += u.CacheCreationTokens
			m.TotalTokens = m.InputTokens + m.OutputTokens + m.CacheReadTokens + m.CacheCreationTokens

			r.Totals.InputTokens += u.InputTokens
			r.Totals.OutputTokens += u.OutputTokens
			r.Totals.CacheReadTokens += u.CacheReadTokens
			r.Totals.CacheCreationTokens += u.CacheCreationTokens

			at := parseTS(row.Timestamp)
			if at > 0 {
				day := time.UnixMilli(at).Local().Format("2006-01-02")
				days[day] += total
				if first == 0 || at < first {
					first = at
				}
				if at > last {
					last = at
				}
			}
		}
		_ = f.Close()
		if contributed {
			sessions[file] = struct{}{}
		}
	}

	r.Totals.TotalTokens = r.Totals.InputTokens + r.Totals.OutputTokens + r.Totals.CacheReadTokens + r.Totals.CacheCreationTokens
	r.Totals.Sessions = len(sessions)
	for _, m := range models {
		r.ByModel = append(r.ByModel, *m)
	}
	for day, total := range days {
		r.Daily = append(r.Daily, DayStat{Date: day, TotalTokens: total})
	}
	if first > 0 {
		r.FirstAt = &first
	}
	if last > 0 {
		r.LastAt = &last
	}
}

// ── Codex ───────────────────────────────────────────────────────────────────

type codexTotalTokenUsage struct {
	InputTokens       int64 `json:"input_tokens"`
	CachedInputTokens int64 `json:"cached_input_tokens"`
	OutputTokens      int64 `json:"output_tokens"`
	TotalTokens       int64 `json:"total_tokens"`
}

type codexRateWindow struct {
	UsedPercent        float64 `json:"used_percent"`
	UsedPercentCamel   float64 `json:"usedPercent"`
	WindowMinutes      float64 `json:"window_minutes"`
	WindowDurationMins float64 `json:"window_duration_mins"`
	WindowDurationCml  float64 `json:"windowDurationMins"`
	ResetsAt           any     `json:"resets_at"`
	ResetsAtCamel      any     `json:"resetsAt"`
}

type codexRateLimits struct {
	Primary   *codexRateWindow `json:"primary"`
	Secondary *codexRateWindow `json:"secondary"`
}

type codexLine struct {
	Type      string `json:"type"`
	Timestamp string `json:"timestamp"`
	Payload   *struct {
		Type       string `json:"type"`
		Timestamp  string `json:"timestamp"`
		Model      string `json:"model"`
		Info       *struct {
			TotalTokenUsage *codexTotalTokenUsage `json:"total_token_usage"`
		} `json:"info"`
		RateLimits *codexRateLimits `json:"rate_limits"`
	} `json:"payload"`
}

func fillCodex(r *Report) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	root := filepath.Join(home, ".codex", "sessions")
	scanCodexSessions(r, root)
}

func scanCodexSessions(r *Report, root string) {
	files := listJSONL(root)
	models := map[string]*ModelStat{}
	days := map[string]int64{}
	var first, last int64
	sessions := 0
	var latestLimits *Limits
	var latestLimitsAt int64 = -1

	for _, file := range files {
		f, err := os.Open(file)
		if err != nil {
			continue
		}
		var (
			usage        *codexTotalTokenUsage
			model        string
			at           int64
			rateLimits   *codexRateLimits
			rateLimitsAt int64
		)
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			line := sc.Bytes()
			if len(line) == 0 {
				continue
			}
			var row codexLine
			if json.Unmarshal(line, &row) != nil || row.Payload == nil {
				continue
			}
			p := row.Payload
			switch row.Type {
			case "session_meta":
				if at == 0 {
					ts := p.Timestamp
					if ts == "" {
						ts = row.Timestamp
					}
					at = parseTS(ts)
				}
			case "turn_context":
				if strings.TrimSpace(p.Model) != "" {
					model = strings.TrimSpace(p.Model)
				}
			case "event_msg":
				if p.Type == "token_count" {
					if p.Info != nil && p.Info.TotalTokenUsage != nil {
						cp := *p.Info.TotalTokenUsage
						usage = &cp
					}
					if p.RateLimits != nil {
						cp := *p.RateLimits
						rateLimits = &cp
						ts := p.Timestamp
						if ts == "" {
							ts = row.Timestamp
						}
						rateLimitsAt = parseTS(ts)
					}
				}
			}
		}
		_ = f.Close()

		when := rateLimitsAt
		if when == 0 {
			when = at
		}
		if rateLimits != nil && when >= latestLimitsAt {
			if built := buildCodexLimits(rateLimits, rateLimitsAt); built != nil {
				latestLimits = built
				latestLimitsAt = when
			}
		}

		if usage == nil {
			continue
		}
		total := usage.TotalTokens
		if total == 0 {
			total = usage.InputTokens + usage.OutputTokens
		}
		if total <= 0 {
			continue
		}
		sessions++
		key := model
		if key == "" {
			key = "codex"
		}
		m := models[key]
		if m == nil {
			m = &ModelStat{Model: key}
			models[key] = m
		}
		m.InputTokens += usage.InputTokens
		m.OutputTokens += usage.OutputTokens
		m.CacheReadTokens += usage.CachedInputTokens
		m.TotalTokens += total

		r.Totals.InputTokens += usage.InputTokens
		r.Totals.OutputTokens += usage.OutputTokens
		r.Totals.CacheReadTokens += usage.CachedInputTokens
		r.Totals.TotalTokens += total

		if at == 0 {
			if info, err := os.Stat(file); err == nil {
				at = info.ModTime().UnixMilli()
			}
		}
		if at > 0 {
			day := time.UnixMilli(at).Local().Format("2006-01-02")
			days[day] += total
			if first == 0 || at < first {
				first = at
			}
			if at > last {
				last = at
			}
		}
	}

	r.Totals.Sessions = sessions
	for _, m := range models {
		r.ByModel = append(r.ByModel, *m)
	}
	for day, total := range days {
		r.Daily = append(r.Daily, DayStat{Date: day, TotalTokens: total})
	}
	if first > 0 {
		r.FirstAt = &first
	}
	if last > 0 {
		r.LastAt = &last
	}
	r.Limits = latestLimits
}

func codexWindowLabel(minutes float64) string {
	m := int(math.Round(minutes))
	if m <= 0 {
		return "Limit"
	}
	if m%10080 == 0 {
		w := m / 10080
		if w == 1 {
			return "Weekly limit"
		}
		return fmt.Sprintf("%d-week limit", w)
	}
	if m%1440 == 0 {
		d := m / 1440
		if d == 1 {
			return "Daily limit"
		}
		return fmt.Sprintf("%d-day limit", d)
	}
	if m%60 == 0 {
		return fmt.Sprintf("%dh limit", m/60)
	}
	return fmt.Sprintf("%dm limit", m)
}

func toCodexWindow(w *codexRateWindow, eventTsMs int64) *Window {
	if w == nil {
		return nil
	}
	used := w.UsedPercent
	if used == 0 {
		used = w.UsedPercentCamel
	}
	mins := w.WindowMinutes
	if mins == 0 {
		mins = w.WindowDurationMins
	}
	if mins == 0 {
		mins = w.WindowDurationCml
	}
	if mins <= 0 && used <= 0 {
		return nil
	}
	resetsRaw := w.ResetsAt
	if resetsRaw == nil {
		resetsRaw = w.ResetsAtCamel
	}
	return &Window{
		Label:       codexWindowLabel(mins),
		UsedPercent: clampPct(math.Round(used)),
		ResetsAt:    formatResetAny(resetsRaw, eventTsMs),
	}
}

func buildCodexLimits(rl *codexRateLimits, eventTsMs int64) *Limits {
	if rl == nil {
		return nil
	}
	var windows []Window
	if w := toCodexWindow(rl.Primary, eventTsMs); w != nil {
		windows = append(windows, *w)
	}
	if w := toCodexWindow(rl.Secondary, eventTsMs); w != nil {
		windows = append(windows, *w)
	}
	if len(windows) == 0 {
		return nil
	}
	return &Limits{Windows: windows, Source: "last session"}
}

// ── Antigravity (agy) ───────────────────────────────────────────────────────

type agyTranscriptLine struct {
	Type                string `json:"type"`
	Model               string `json:"model"`
	CreatedAt           string `json:"created_at"`
	InputTokens         int64  `json:"input_tokens"`
	OutputTokens        int64  `json:"output_tokens"`
	CacheReadTokens     int64  `json:"cache_read_tokens"`
	CacheCreationTokens int64  `json:"cache_creation_tokens"`
}

func fillAntigravity(r *Report, bin string) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	brainDir := filepath.Join(home, ".gemini", "antigravity-cli", "brain")
	if bin == "" {
		if p, err := exec.LookPath("agy"); err == nil {
			bin = p
		}
	}
	var limits *Limits
	var wg sync.WaitGroup
	if bin != "" {
		wg.Add(1)
		go func() {
			defer wg.Done()
			limits = fetchAntigravityLimits(bin)
		}()
	}
	scanAntigravityBrain(r, brainDir)
	wg.Wait()
	r.Limits = limits
}

func scanAntigravityBrain(r *Report, brainDir string) {
	entries, err := os.ReadDir(brainDir)
	if err != nil {
		return
	}
	models := map[string]*ModelStat{}
	days := map[string]int64{}
	var first, last int64
	sessions := 0

	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		logsDir := filepath.Join(brainDir, e.Name(), ".system_generated", "logs")
		file := filepath.Join(logsDir, "transcript.jsonl")
		if _, err := os.Stat(file); err != nil {
			file = filepath.Join(logsDir, "transcript_full.jsonl")
			if _, err := os.Stat(file); err != nil {
				continue
			}
		}
		f, err := os.Open(file)
		if err != nil {
			continue
		}
		contributed := false
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			line := sc.Bytes()
			if len(line) == 0 || !strings.Contains(string(line), `"PLANNER_RESPONSE"`) {
				continue
			}
			var row agyTranscriptLine
			if json.Unmarshal(line, &row) != nil || row.Type != "PLANNER_RESPONSE" {
				continue
			}
			model := strings.TrimSpace(row.Model)
			if model == "" {
				continue
			}
			total := row.InputTokens + row.OutputTokens + row.CacheReadTokens + row.CacheCreationTokens
			if total <= 0 {
				continue
			}
			contributed = true
			m := models[model]
			if m == nil {
				m = &ModelStat{Model: model}
				models[model] = m
			}
			m.InputTokens += row.InputTokens
			m.OutputTokens += row.OutputTokens
			m.CacheReadTokens += row.CacheReadTokens
			m.CacheCreationTokens += row.CacheCreationTokens
			m.TotalTokens = m.InputTokens + m.OutputTokens + m.CacheReadTokens + m.CacheCreationTokens

			r.Totals.InputTokens += row.InputTokens
			r.Totals.OutputTokens += row.OutputTokens
			r.Totals.CacheReadTokens += row.CacheReadTokens
			r.Totals.CacheCreationTokens += row.CacheCreationTokens

			at := parseTS(row.CreatedAt)
			if at > 0 {
				day := time.UnixMilli(at).Local().Format("2006-01-02")
				days[day] += total
				if first == 0 || at < first {
					first = at
				}
				if at > last {
					last = at
				}
			}
		}
		_ = f.Close()
		if contributed {
			sessions++
		}
	}

	r.Totals.TotalTokens = r.Totals.InputTokens + r.Totals.OutputTokens + r.Totals.CacheReadTokens + r.Totals.CacheCreationTokens
	r.Totals.Sessions = sessions
	for _, m := range models {
		r.ByModel = append(r.ByModel, *m)
	}
	for day, total := range days {
		r.Daily = append(r.Daily, DayStat{Date: day, TotalTokens: total})
	}
	if first > 0 {
		r.FirstAt = &first
	}
	if last > 0 {
		r.LastAt = &last
	}
}

var effortSuffixRE = regexp.MustCompile(`(?i)\s*\((?:none|low|medium|high|xhigh|extra high|max)\)\s*$`)

func baseAgyModelName(name string) string {
	trimmed := strings.TrimSpace(effortSuffixRE.ReplaceAllString(name, ""))
	if trimmed != "" {
		return trimmed
	}
	return name
}

func agyPoolForBucket(id, name string) string {
	probe := strings.ToLower(id + " " + name)
	switch {
	case strings.Contains(probe, "flash"):
		return "Gemini Flash"
	case strings.Contains(probe, "claude") || strings.Contains(probe, "gpt") || strings.Contains(probe, "openai"):
		return "Claude / GPT"
	case strings.Contains(probe, "gemini"):
		return "Gemini Pro"
	default:
		if name != "" {
			return baseAgyModelName(name)
		}
		return id
	}
}

func fetchAntigravityLimits(bin string) *Limits {
	out, ok := runCommandWithTimeout(bin, []string{"usage", "--json"}, 18*time.Second)
	if !ok || len(out) == 0 {
		return nil
	}
	raw := string(out)
	idx := strings.IndexByte(raw, '{')
	if idx < 0 {
		return nil
	}
	var parsed struct {
		Command struct {
			Data struct {
				Groups []struct {
					Name    string `json:"name"`
					Buckets []struct {
						ID                string   `json:"id"`
						Name              string   `json:"name"`
						RemainingFraction *float64 `json:"remaining_fraction"`
						ResetTime         any      `json:"reset_time"`
						ResetsAt          any      `json:"resets_at"`
					} `json:"buckets"`
				} `json:"groups"`
			} `json:"data"`
		} `json:"command"`
	}
	if json.Unmarshal([]byte(raw[idx:]), &parsed) != nil {
		return nil
	}
	groups := parsed.Command.Data.Groups
	if len(groups) == 0 {
		return nil
	}
	totalBuckets := 0
	for _, g := range groups {
		totalBuckets += len(g.Buckets)
	}
	if totalBuckets == 0 {
		return nil
	}
	collapse := len(groups) == 1 && totalBuckets > 6
	order := []string{}
	byLabel := map[string]Window{}
	for _, g := range groups {
		for _, b := range g.Buckets {
			if b.RemainingFraction == nil {
				continue
			}
			name := b.Name
			if name == "" {
				name = b.ID
			}
			if name == "" {
				continue
			}
			label := baseAgyModelName(name)
			if collapse {
				label = agyPoolForBucket(b.ID, name)
			}
			used := clampPct(math.Round((1 - *b.RemainingFraction) * 100))
			resetRaw := b.ResetTime
			if resetRaw == nil {
				resetRaw = b.ResetsAt
			}
			resets := formatResetAny(resetRaw, 0)
			prev, exists := byLabel[label]
			if !exists {
				order = append(order, label)
				byLabel[label] = Window{Label: label, UsedPercent: used, ResetsAt: resets}
			} else if used > prev.UsedPercent || (used == prev.UsedPercent && prev.ResetsAt == "" && resets != "") {
				byLabel[label] = Window{Label: label, UsedPercent: used, ResetsAt: resets}
			}
		}
	}
	windows := make([]Window, 0, len(order))
	for _, label := range order {
		windows = append(windows, byLabel[label])
	}
	if len(windows) == 0 {
		return nil
	}
	return &Limits{Windows: windows, Source: "live"}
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

var (
	ansiRE   = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)
	windowRE = regexp.MustCompile(`(?i)^(.+?):\s*(\d+)%\s*used(?:\s*[·•]\s*resets\s*(.+?))?\s*$`)
	tzRE     = regexp.MustCompile(`\s*\([^)]*\)\s*$`)
	noteRE   = regexp.MustCompile(`(?i)subscription|api|credit|plan`)
)

func fetchClaudeUsageLimits(bin string) *Limits {
	out, ok := runCommandWithTimeout(bin, []string{"-p", "/usage", "--output-format", "text"}, 25*time.Second)
	if !ok || len(out) == 0 {
		return nil
	}
	text := ansiRE.ReplaceAllString(string(out), "")
	var windows []Window
	var note string
	for _, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		m := windowRE.FindStringSubmatch(line)
		if m != nil {
			pct, _ := strconv.ParseFloat(m[2], 64)
			resets := strings.TrimSpace(tzRE.ReplaceAllString(strings.TrimSpace(m[3]), ""))
			windows = append(windows, Window{
				Label:       strings.TrimSpace(m[1]),
				UsedPercent: clampPct(pct),
				ResetsAt:    resets,
			})
			continue
		}
		if note == "" && noteRE.MatchString(line) {
			note = line
		}
	}
	if len(windows) == 0 {
		return nil
	}
	return &Limits{Windows: windows, Source: "live", Note: note}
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
