package agentusage

import (
	"context"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const agyUsageTimeout = 18 * time.Second

func scanAntigravity(r *Report, m *Machine) {
	scanAntigravityBrain(r, m.path(".gemini", "antigravity-cli", "brain"))
}

func scanAntigravityBrain(r *Report, brainDir string) {
	entries, _ := os.ReadDir(brainDir)
	var files []string
	for _, e := range entries {
		logs := filepath.Join(brainDir, e.Name(), ".system_generated", "logs")
		for _, name := range []string{"transcript.jsonl", "transcript_full.jsonl"} {
			if _, err := os.Stat(filepath.Join(logs, name)); err == nil {
				files = append(files, filepath.Join(logs, name))
				break
			}
		}
	}
	scanFiles(r, files, parseAgyTranscriptFile)
}

func parseAgyTranscriptFile(file string) ([]usageRec, bool) {
	var recs []usageRec
	ok := jsonLines(file, `"PLANNER_RESPONSE"`, func(_ []byte, row fields) {
		rec := row.tokens()
		rec.model, rec.tsMs = row.text("model"), row.at("created_at")
		if row.text("type") == "PLANNER_RESPONSE" && rec.model != "" && rec.total() > 0 {
			recs = append(recs, rec)
		}
	})
	return recs, ok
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

// antigravityLimits asks the CLI for each model's quota; it has no windows
// for the plan as a whole.
func antigravityLimits(ctx context.Context, m *Machine, ref AdapterRef) (*Limits, error) {
	if ref.Path == "" {
		return nil, nil
	}
	doc, err := m.askCLI(ctx, agyUsageTimeout, ref.Path, "usage", "--json")
	if err != nil {
		return nil, err
	}
	return antigravityWindows(doc), nil
}

func antigravityWindows(doc fields) *Limits {
	groups := doc.object("command").object("data").list("groups")
	buckets := []fields{}
	for _, g := range groups {
		buckets = append(buckets, g.list("buckets")...)
	}
	// One long flat list reads better as the few pools the models share.
	collapse := len(groups) == 1 && len(buckets) > 6
	pools := newPools()
	for _, b := range buckets {
		left, ok := b.number("remaining_fraction")
		id := b.text("id")
		name := b.text("name", "id")
		if !ok || name == "" {
			continue
		}
		label := baseAgyModelName(name)
		if collapse {
			label = agyPoolForBucket(id, name)
		}
		pools.add(Window{Label: label, UsedPercent: percent((1 - left) * 100), ResetsAt: b.reset("reset_time", "resets_at")})
	}
	return limitsOf(pools.windows, "")
}

// pools keeps the fullest window of each label, in the order they came.
type pools struct {
	windows []Window
	at      map[string]int
}

func newPools() *pools { return &pools{at: map[string]int{}} }

func (p *pools) add(w Window) {
	i, known := p.at[w.Label]
	if !known {
		p.at[w.Label] = len(p.windows)
		p.windows = append(p.windows, w)
		return
	}
	old := p.windows[i]
	if w.UsedPercent > old.UsedPercent || (w.UsedPercent == old.UsedPercent && old.ResetsAt == "") {
		p.windows[i] = w
	}
}
