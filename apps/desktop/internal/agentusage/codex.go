package agentusage

import (
	"bufio"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
)

func init() {
	Register(codexProvider{})
}

type codexProvider struct{}

func (codexProvider) IDs() []string { return []string{"codex"} }

func (codexProvider) Fill(r *Report, _ AdapterRef) {
	fillCodex(r)
}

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
		Type      string `json:"type"`
		Timestamp string `json:"timestamp"`
		Model     string `json:"model"`
		Info      *struct {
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
	scanCodexSessions(r, filepath.Join(home, ".codex", "sessions"))
}

func scanCodexSessions(r *Report, root string) {
	files := listJSONL(root)
	acc := newReportAccumulator()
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
		if at == 0 {
			if info, err := os.Stat(file); err == nil {
				at = info.ModTime().UnixMilli()
			}
		}
		key := model
		if key == "" {
			key = "codex"
		}
		acc.add(key, usage.InputTokens, usage.OutputTokens, usage.CachedInputTokens, 0, total, at)
		acc.addSession()
	}

	acc.flush(r)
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
