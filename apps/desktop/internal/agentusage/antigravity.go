package agentusage

import (
	"bufio"
	"encoding/json"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"qterm/internal/filecache"
)

func init() {
	Register(antigravityProvider{})
}

type antigravityProvider struct{}

func (antigravityProvider) IDs() []string { return []string{"agy", "antigravity"} }

func (antigravityProvider) Fill(r *Report, ref AdapterRef) {
	fillAntigravity(r, ref.Path, ref.Fresh)
}

func (antigravityProvider) Limits(ref AdapterRef) *Limits {
	return agyLiveLimits(resolveAgyBin(ref.Path), ref.Fresh)
}

// agyLimitsThrottle keeps background ticks from spawning `agy usage` often.
const agyLimitsThrottle = 5 * time.Minute

func resolveAgyBin(bin string) string {
	if bin != "" {
		return bin
	}
	if p, err := exec.LookPath("agy"); err == nil {
		return p
	}
	return ""
}

func agyLiveLimits(bin string, fresh bool) *Limits {
	if bin == "" {
		return nil
	}
	return liveLimits.getTTL("agy:"+bin, agyLimitsThrottle, fresh, func() *Limits {
		return fetchAntigravityLimits(bin)
	})
}

type agyTranscriptLine struct {
	Type                string `json:"type"`
	Model               string `json:"model"`
	CreatedAt           string `json:"created_at"`
	InputTokens         int64  `json:"input_tokens"`
	OutputTokens        int64  `json:"output_tokens"`
	CacheReadTokens     int64  `json:"cache_read_tokens"`
	CacheCreationTokens int64  `json:"cache_creation_tokens"`
}

type agyUsageRec struct {
	model               string
	inputTokens         int64
	outputTokens        int64
	cacheReadTokens     int64
	cacheCreationTokens int64
	totalTokens         int64
	tsMs                int64
}

var agyTranscriptCache = filecache.New[[]agyUsageRec](10_000)

func fillAntigravity(r *Report, bin string, fresh bool) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	brainDir := filepath.Join(home, ".gemini", "antigravity-cli", "brain")
	bin = resolveAgyBin(bin)
	var limits *Limits
	var wg sync.WaitGroup
	if bin != "" {
		wg.Add(1)
		go func() {
			defer wg.Done()
			limits = agyLiveLimits(bin, fresh)
		}()
	}
	scanAntigravityBrain(r, brainDir)
	wg.Wait()
	r.Limits = limits
}

func parseAgyTranscriptFile(file string) ([]agyUsageRec, bool) {
	f, err := os.Open(file)
	if err != nil {
		return nil, false
	}
	defer f.Close()

	var recs []agyUsageRec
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
		recs = append(recs, agyUsageRec{
			model:               model,
			inputTokens:         row.InputTokens,
			outputTokens:        row.OutputTokens,
			cacheReadTokens:     row.CacheReadTokens,
			cacheCreationTokens: row.CacheCreationTokens,
			totalTokens:         total,
			tsMs:                parseTS(row.CreatedAt),
		})
	}
	return recs, true
}

func scanAntigravityBrain(r *Report, brainDir string) {
	entries, err := os.ReadDir(brainDir)
	if err != nil {
		return
	}
	acc := newReportAccumulator()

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
		recs, _, ok := agyTranscriptCache.Get(file, func() ([]agyUsageRec, bool) {
			return parseAgyTranscriptFile(file)
		})
		if !ok || len(recs) == 0 {
			continue
		}
		for _, rec := range recs {
			acc.add(
				rec.model,
				rec.inputTokens,
				rec.outputTokens,
				rec.cacheReadTokens,
				rec.cacheCreationTokens,
				rec.totalTokens,
				rec.tsMs,
			)
		}
		acc.addSession()
	}

	acc.flush(r)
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
