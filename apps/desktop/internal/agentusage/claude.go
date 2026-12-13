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
)

func init() {
	Register(claudeProvider{})
}

type claudeProvider struct{}

func (claudeProvider) IDs() []string { return []string{"claude"} }

func (claudeProvider) Fill(r *Report, ref AdapterRef) {
	fillClaude(r, ref.Path)
}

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
	acc := newReportAccumulator()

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
			acc.add(
				strings.TrimSpace(row.Message.Model),
				u.InputTokens,
				u.OutputTokens,
				u.CacheReadTokens,
				u.CacheCreationTokens,
				total,
				parseTS(row.Timestamp),
			)
		}
		_ = f.Close()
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
