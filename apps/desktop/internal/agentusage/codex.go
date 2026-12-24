package agentusage

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"strings"

	"qterm/internal/filecache"
)

const codexUsageURL = "https://chatgpt.com/backend-api/wham/usage"

// codexLimits asks the account's usage endpoint with the CLI's own login. An
// API key has no plan to report on; the last session's record stands in.
func codexLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	tokens := m.readJSON(".codex", "auth.json").object("tokens")
	token := tokens.text("access_token")
	if token == "" {
		return nil, nil
	}
	headers := map[string]string{"OpenAI-Beta": "codex-1", "originator": "qterm"}
	if account := tokens.text("account_id"); account != "" {
		headers["ChatGPT-Account-Id"] = account
	}
	doc, err := m.ask(ctx, request{url: codexUsageURL, token: token, headers: headers})
	if err != nil {
		return nil, err
	}
	return codexAccountLimits(doc), nil
}

func codexAccountLimits(doc fields) *Limits {
	var windows []Window
	rate := doc.object("rate_limit")
	for _, key := range []string{"primary_window", "secondary_window"} {
		w := rate.object(key)
		seconds, _ := w.number("limit_window_seconds")
		used, _ := w.number("used_percent")
		if win := toCodexWindow(&codexRateWindow{
			UsedPercent: used, WindowMinutes: math.Ceil(seconds / 60), ResetsAt: w["reset_at"],
		}, 0); w != nil && win != nil {
			windows = append(windows, *win)
		}
	}
	if cap := doc.object("spend_control").object("individual_limit"); cap != nil {
		if left, ok := cap.number("remaining_percent"); ok {
			// Credits are spent once the plan's windows run out.
			windows = append(windows, Window{
				Label: "Monthly credit limit", UsedPercent: percent(100 - left), ResetsAt: cap.reset("reset_at"), Kind: KindExtra,
			})
		}
	}
	credits := doc.object("credits")
	has, _ := credits["has_credits"].(bool)
	unlimited, _ := credits["unlimited"].(bool)
	if left, ok := credits.number("balance"); ok && has && !unlimited && len(windows) > 0 {
		windows[len(windows)-1].Detail = fmt.Sprintf("%.0f credits left", left)
	}
	return limitsOf(windows, planNote(doc.text("plan_type")))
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

type codexFileScan struct {
	usage        *codexTotalTokenUsage
	model        string
	at           int64
	rateLimits   *codexRateLimits
	rateLimitsAt int64
}

var codexSessionCache = filecache.New[codexFileScan](10_000)

func scanCodex(r *Report, m *Machine) { scanCodexSessions(r, m.path(".codex", "sessions")) }

func parseCodexSessionFile(file string) (codexFileScan, bool) {
	f, err := os.Open(file)
	if err != nil {
		return codexFileScan{}, false
	}
	defer f.Close()

	var scan codexFileScan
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
			if scan.at == 0 {
				ts := p.Timestamp
				if ts == "" {
					ts = row.Timestamp
				}
				scan.at = parseTS(ts)
			}
		case "turn_context":
			if strings.TrimSpace(p.Model) != "" {
				scan.model = strings.TrimSpace(p.Model)
			}
		case "event_msg":
			if p.Type == "token_count" {
				if p.Info != nil && p.Info.TotalTokenUsage != nil {
					cp := *p.Info.TotalTokenUsage
					scan.usage = &cp
				}
				if p.RateLimits != nil {
					cp := *p.RateLimits
					scan.rateLimits = &cp
					ts := p.Timestamp
					if ts == "" {
						ts = row.Timestamp
					}
					scan.rateLimitsAt = parseTS(ts)
				}
			}
		}
	}
	return scan, true
}

func scanCodexSessions(r *Report, root string) {
	files := listJSONL(root)
	acc := newReportAccumulator()
	var latestLimits *Limits
	var latestLimitsAt int64 = -1

	for _, file := range files {
		scan, mtimeMs, ok := codexSessionCache.Get(file, func() (codexFileScan, bool) {
			return parseCodexSessionFile(file)
		})
		if !ok {
			continue
		}

		when := scan.rateLimitsAt
		if when == 0 {
			when = scan.at
		}
		if scan.rateLimits != nil && when >= latestLimitsAt {
			if built := buildCodexLimits(scan.rateLimits, scan.rateLimitsAt); built != nil {
				latestLimits = built
				latestLimitsAt = when
			}
		}

		if scan.usage == nil {
			continue
		}
		total := scan.usage.TotalTokens
		if total == 0 {
			total = scan.usage.InputTokens + scan.usage.OutputTokens
		}
		if total <= 0 {
			continue
		}
		at := scan.at
		if at == 0 {
			at = mtimeMs
		}
		key := scan.model
		if key == "" {
			key = "codex"
		}
		// Its input count includes what was read from the cache, which costs
		// less: keep the two apart.
		cached := min(scan.usage.CachedInputTokens, scan.usage.InputTokens)
		acc.add(key, scan.usage.InputTokens-cached, scan.usage.OutputTokens, cached, 0, total, at)
		acc.sessions++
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
		Kind:        kindForMinutes(mins),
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
