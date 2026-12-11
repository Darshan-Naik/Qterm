// Package agentusage reports token usage and live rate-limit windows per agent CLI.
package agentusage

import (
	"bufio"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Window is one live rate-limit gauge from a CLI usage command.
type Window struct {
	Label       string  `json:"label"`
	UsedPercent float64 `json:"usedPercent"`
	ResetsAt    string  `json:"resetsAt,omitempty"`
	Detail      string  `json:"detail,omitempty"`
}

// Limits is a set of live rate-limit windows.
type Limits struct {
	Windows []Window `json:"windows"`
	Source  string   `json:"source"`
	Note    string   `json:"note,omitempty"`
}

// ModelStat is a per-model rollup.
type ModelStat struct {
	Model               string  `json:"model"`
	InputTokens         int64   `json:"inputTokens"`
	OutputTokens        int64   `json:"outputTokens"`
	CacheReadTokens     int64   `json:"cacheReadTokens"`
	CacheCreationTokens int64   `json:"cacheCreationTokens"`
	TotalTokens         int64   `json:"totalTokens"`
	CostUSD             *float64 `json:"costUsd"`
}

// DayStat is one local calendar day's total.
type DayStat struct {
	Date        string `json:"date"`
	TotalTokens int64  `json:"totalTokens"`
}

// Totals aggregates tokens across sessions.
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

// Collect builds reports for the given adapters. Missing history is fine.
func Collect(adapters []AdapterRef) []Report {
	out := make([]Report, 0, len(adapters))
	for _, a := range adapters {
		r := Report{
			AdapterID: a.ID,
			Name:      a.Name,
			ByModel:   []ModelStat{},
			Daily:     []DayStat{},
		}
		switch strings.ToLower(strings.TrimSpace(a.ID)) {
		case "claude":
			fillClaude(&r, a.Path)
		default:
			// Other adapters: still surface an empty card so the modal can
			// show which agents are connected without inventing numbers.
		}
		out = append(out, r)
	}
	return out
}

func fillClaude(r *Report, bin string) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	root := filepath.Join(home, ".claude", "projects")
	scanTranscripts(r, root)
	if bin == "" {
		if p, err := exec.LookPath("claude"); err == nil {
			bin = p
		}
	}
	if bin != "" {
		r.Limits = fetchUsageLimits(bin)
	}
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
		ID    string     `json:"id"`
		Model string     `json:"model"`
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
		sessions[file] = struct{}{}
		f, err := os.Open(file)
		if err != nil {
			continue
		}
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
				days[day] += u.InputTokens + u.OutputTokens + u.CacheReadTokens + u.CacheCreationTokens
				if first == 0 || at < first {
					first = at
				}
				if at > last {
					last = at
				}
			}
		}
		_ = f.Close()
	}

	r.Totals.TotalTokens = r.Totals.InputTokens + r.Totals.OutputTokens + r.Totals.CacheReadTokens + r.Totals.CacheCreationTokens
	r.Totals.Sessions = len(sessions)
	for _, m := range models {
		r.ByModel = append(r.ByModel, *m)
	}
	for day, total := range days {
		r.Daily = append(r.Daily, DayStat{Date: day, TotalTokens: total})
	}
	sortDayStats(r.Daily)
	if len(r.Daily) > 30 {
		r.Daily = r.Daily[len(r.Daily)-30:]
	}
	if first > 0 {
		r.FirstAt = &first
	}
	if last > 0 {
		r.LastAt = &last
	}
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
	for i := 0; i < len(days); i++ {
		for j := i + 1; j < len(days); j++ {
			if days[j].Date < days[i].Date {
				days[i], days[j] = days[j], days[i]
			}
		}
	}
}

var (
	ansiRE   = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)
	windowRE = regexp.MustCompile(`(?i)^(.+?):\s*(\d+)%\s*used(?:\s*[·•]\s*resets\s*(.+?))?\s*$`)
)

func fetchUsageLimits(bin string) *Limits {
	ctxTimeout := 25 * time.Second
	cmd := exec.Command(bin, "-p", "/usage", "--output-format", "text")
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
	case <-time.After(ctxTimeout):
		_ = cmd.Process.Kill()
		<-done
		return nil
	}
	if err != nil && len(out) == 0 {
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
			resets := strings.TrimSpace(m[3])
			resets = regexp.MustCompile(`\s*\([^)]*\)\s*$`).ReplaceAllString(resets, "")
			windows = append(windows, Window{
				Label:       strings.TrimSpace(m[1]),
				UsedPercent: clampPct(pct),
				ResetsAt:    strings.TrimSpace(resets),
			})
			continue
		}
		if note == "" && regexp.MustCompile(`(?i)subscription|api|credit|plan`).MatchString(line) {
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
