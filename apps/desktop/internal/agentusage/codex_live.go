package agentusage

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Live Codex limits from the ChatGPT usage endpoint, read with the token the
// CLI keeps in $CODEX_HOME/auth.json. The last session's recorded windows
// stay the fallback when this can't answer.

const (
	codexWhamUsageURL = "https://chatgpt.com/backend-api/wham/usage"
	codexWhamTimeout  = 8 * time.Second
)

var codexWhamBackoff = newTokenBackoff()

func codexHome() string {
	if h := strings.TrimSpace(os.Getenv("CODEX_HOME")); h != "" {
		return h
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".codex")
}

// CodexAuthPath is where the Codex CLI keeps its login.
func CodexAuthPath() string {
	h := codexHome()
	if h == "" {
		return ""
	}
	return filepath.Join(h, "auth.json")
}

type codexAuthFile struct {
	Tokens *struct {
		AccessToken any `json:"access_token"`
		AccountID   any `json:"account_id"`
	} `json:"tokens"`
}

type whamWindow struct {
	UsedPercent        any `json:"used_percent"`
	LimitWindowSeconds any `json:"limit_window_seconds"`
	ResetAt            any `json:"reset_at"`
}

type whamUsage struct {
	PlanType  any `json:"plan_type"`
	RateLimit *struct {
		Primary   *whamWindow `json:"primary_window"`
		Secondary *whamWindow `json:"secondary_window"`
	} `json:"rate_limit"`
	SpendControl *struct {
		IndividualLimit *struct {
			RemainingPercent any `json:"remaining_percent"`
			ResetAt          any `json:"reset_at"`
		} `json:"individual_limit"`
	} `json:"spend_control"`
	Credits *struct {
		HasCredits any `json:"has_credits"`
		Unlimited  any `json:"unlimited"`
		Balance    any `json:"balance"`
	} `json:"credits"`
}

func whamToRateWindow(w *whamWindow) *codexRateWindow {
	if w == nil {
		return nil
	}
	used, _ := num(w.UsedPercent)
	secs, _ := num(w.LimitWindowSeconds)
	mins := 0.0
	if secs > 0 {
		mins = math.Ceil(secs / 60)
	}
	return &codexRateWindow{UsedPercent: used, WindowMinutes: mins, ResetsAt: w.ResetAt}
}

func fetchCodexWhamLimits() *Limits {
	path := CodexAuthPath()
	if path == "" {
		return nil
	}
	var auth codexAuthFile
	if !readJSONFile(path, &auth) || auth.Tokens == nil {
		return nil
	}
	token := str(auth.Tokens.AccessToken)
	if token == "" {
		return nil
	}
	key := tokenKey(token)
	if codexWhamBackoff.blocked(key) {
		return nil
	}
	headers := map[string]string{
		"Authorization": "Bearer " + token,
		"OpenAI-Beta":   "codex-1",
		"originator":    "qterm",
		"Accept":        "application/json",
	}
	if acct := str(auth.Tokens.AccountID); acct != "" {
		headers["ChatGPT-Account-Id"] = acct
	}
	res := fetchJSONDetailed(codexWhamUsageURL, httpRequest{headers: headers, timeout: codexWhamTimeout})
	codexWhamBackoff.note(key, res)
	if !res.ok {
		return nil
	}
	var payload whamUsage
	if json.Unmarshal(res.body, &payload) != nil {
		return nil
	}
	var windows []Window
	if payload.RateLimit != nil {
		if w := toCodexWindow(whamToRateWindow(payload.RateLimit.Primary), 0); w != nil {
			windows = append(windows, *w)
		}
		if w := toCodexWindow(whamToRateWindow(payload.RateLimit.Secondary), 0); w != nil {
			windows = append(windows, *w)
		}
	}
	if sc := payload.SpendControl; sc != nil && sc.IndividualLimit != nil {
		if remaining, ok := num(sc.IndividualLimit.RemainingPercent); ok {
			windows = append(windows, Window{
				Label:       "Monthly credit limit",
				UsedPercent: clampPct(math.Round(100 - remaining)),
				ResetsAt:    formatResetAny(sc.IndividualLimit.ResetAt, 0),
				// Credits are spent once the plan's windows run out.
				Kind: WindowKindExtra,
			})
		}
	}
	if c := payload.Credits; c != nil && c.HasCredits == true && c.Unlimited != true && len(windows) > 0 {
		if bal, ok := num(c.Balance); ok {
			last := &windows[len(windows)-1]
			if last.Detail == "" {
				last.Detail = fmt.Sprintf("%s credits remaining", groupThousands(int64(math.Round(bal))))
			}
		}
	}
	if len(windows) == 0 {
		return nil
	}
	note := ""
	if plan := str(payload.PlanType); plan != "" {
		note = strings.ToUpper(plan[:1]) + plan[1:] + " plan"
	}
	return &Limits{Windows: windows, Source: "live", Note: note}
}

// groupThousands: 12345 → "12,345".
func groupThousands(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprintf("%d", n)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	if neg {
		return "-" + b.String()
	}
	return b.String()
}

func codexLiveLimits(fresh bool) *Limits {
	return liveLimits.get("codex:wham", fresh, fetchCodexWhamLimits)
}
