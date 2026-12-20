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
	"sync"
	"time"

	"qterm/internal/filecache"
)

func init() {
	Register(claudeProvider{})
}

type claudeProvider struct{}

func (claudeProvider) IDs() []string { return []string{"claude"} }

func (claudeProvider) Fill(r *Report, ref AdapterRef) {
	fillClaude(r, ref.Path, ref.Fresh)
}

func (claudeProvider) Limits(ref AdapterRef) *Limits {
	return claudeLiveLimits(resolveClaudeBin(ref.Path), ref.Fresh)
}

type claudeUsageRec struct {
	key                 string
	model               string
	inputTokens         int64
	outputTokens        int64
	cacheReadTokens     int64
	cacheCreationTokens int64
	totalTokens         int64
	tsMs                int64
}

var claudeTranscriptCache = filecache.New[[]claudeUsageRec](10_000)

func resolveClaudeBin(bin string) string {
	if bin != "" {
		return bin
	}
	if p, err := exec.LookPath("claude"); err == nil {
		return p
	}
	return ""
}

// claudeLiveLimits tries the OAuth endpoint first and falls back to the
// text the CLI's /usage command prints.
func claudeLiveLimits(bin string, fresh bool) *Limits {
	return liveLimits.get("claude:"+bin, fresh, func() *Limits {
		if l := fetchClaudeOAuthLimits(); l != nil {
			return l
		}
		if bin == "" {
			return nil
		}
		return fetchClaudeUsageLimits(bin)
	})
}

func fillClaude(r *Report, bin string, fresh bool) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	root := filepath.Join(home, ".claude", "projects")
	bin = resolveClaudeBin(bin)
	var limits *Limits
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		limits = claudeLiveLimits(bin, fresh)
	}()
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

func parseClaudeTranscriptFile(file string) ([]claudeUsageRec, bool) {
	f, err := os.Open(file)
	if err != nil {
		return nil, false
	}
	defer f.Close()

	var recs []claudeUsageRec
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
		u := row.Message.Usage
		total := u.InputTokens + u.OutputTokens + u.CacheReadTokens + u.CacheCreationTokens
		if total == 0 {
			continue
		}
		key := row.Message.ID + ":" + row.RequestID
		if key == ":" {
			key = string(line)
		}
		recs = append(recs, claudeUsageRec{
			key:                 key,
			model:               strings.TrimSpace(row.Message.Model),
			inputTokens:         u.InputTokens,
			outputTokens:        u.OutputTokens,
			cacheReadTokens:     u.CacheReadTokens,
			cacheCreationTokens: u.CacheCreationTokens,
			totalTokens:         total,
			tsMs:                parseTS(row.Timestamp),
		})
	}
	return recs, true
}

func scanTranscripts(r *Report, root string) {
	files := listJSONL(root)
	seen := map[string]struct{}{}
	acc := newReportAccumulator()

	for _, file := range files {
		recs, _, ok := claudeTranscriptCache.Get(file, func() ([]claudeUsageRec, bool) {
			return parseClaudeTranscriptFile(file)
		})
		if !ok || len(recs) == 0 {
			continue
		}
		contributed := false
		for _, rec := range recs {
			if _, dup := seen[rec.key]; dup {
				continue
			}
			seen[rec.key] = struct{}{}
			contributed = true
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
		if contributed {
			acc.addSession()
		}
	}

	acc.flush(r)
}

var (
	ansiRE   = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)
	windowRE = regexp.MustCompile(`(?i)^(.+?):\s*(\d+)%\s*used(?:\s*[·•]\s*resets\s*(.+?))?\s*$`)
	tzRE     = regexp.MustCompile(`\s*\([^)]*\)\s*$`)
	noteRE   = regexp.MustCompile(`(?i)subscription|api|credit|plan`)

	extraRE     = regexp.MustCompile(`(?i)extra`)
	sessionRE   = regexp.MustCompile(`(?i)session`)
	weekRE      = regexp.MustCompile(`(?i)week`)
	scopeRE     = regexp.MustCompile(`\(([^)]+)\)`)
	allModelsRE = regexp.MustCompile(`(?i)all models`)
)

// claudeTextWindowKind reads a window's kind off its name in the text report:
// "Current session", "Current week (all models)", "Current week (Opus)",
// "Extra usage".
func claudeTextWindowKind(label string) (WindowKind, bool) {
	switch {
	case extraRE.MatchString(label):
		return WindowKindExtra, false
	case sessionRE.MatchString(label):
		return WindowKindSession, false
	case weekRE.MatchString(label):
		m := scopeRE.FindStringSubmatch(label)
		return WindowKindWeekly, m != nil && !allModelsRE.MatchString(m[1])
	}
	return "", false
}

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
			label := strings.TrimSpace(m[1])
			kind, scoped := claudeTextWindowKind(label)
			windows = append(windows, Window{
				Label:       label,
				UsedPercent: clampPct(pct),
				ResetsAt:    resets,
				Kind:        kind,
				Scoped:      scoped,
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
