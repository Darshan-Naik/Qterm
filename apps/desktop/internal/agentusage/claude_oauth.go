package agentusage

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Fast HTTP read of Claude's plan limits from the OAuth token the CLI keeps
// in the keychain (or ~/.claude/.credentials.json), so a background tick
// never has to spawn a headless CLI just to ask.

const (
	claudeOAuthUsageURL = "https://api.anthropic.com/api/oauth/usage"
	oauthTimeout        = 8 * time.Second
	backoff429          = 5 * time.Minute
	backoff401          = 30 * time.Minute
)

var claudePlanNames = map[string]string{
	"pro":        "Pro",
	"max":        "Max",
	"team":       "Team",
	"enterprise": "Enterprise",
}

// tokenBackoff holds per-token waits so a rejected or rate-limited token
// never hammers an endpoint on periodic ticks.
type tokenBackoff struct {
	mu    sync.Mutex
	until map[string]time.Time
}

func newTokenBackoff() *tokenBackoff { return &tokenBackoff{until: map[string]time.Time{}} }

func tokenKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])[:16]
}

func (b *tokenBackoff) blocked(key string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return time.Now().Before(b.until[key])
}

func (b *tokenBackoff) note(key string, res httpResult) {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch {
	case res.ok:
		delete(b.until, key)
	case res.status == 429:
		wait := backoff429
		if res.retryAfter > wait {
			wait = res.retryAfter
		}
		b.until[key] = time.Now().Add(wait)
	case res.status == 401 || res.status == 403:
		b.until[key] = time.Now().Add(backoff401)
	}
}

var claudeOAuthBackoff = newTokenBackoff()

func claudeConfigDir() string {
	if dir := strings.TrimSpace(os.Getenv("CLAUDE_CONFIG_DIR")); dir != "" {
		return dir
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".claude")
}

// ClaudeCredentialsPath is the file the CLI writes its login to off-keychain.
func ClaudeCredentialsPath() string {
	dir := claudeConfigDir()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, ".credentials.json")
}

type claudeOAuthCreds struct {
	ClaudeAiOauth *struct {
		AccessToken      any `json:"accessToken"`
		SubscriptionType any `json:"subscriptionType"`
	} `json:"claudeAiOauth"`
	AccessToken any `json:"accessToken"`
}

func (c claudeOAuthCreds) token() (string, string) {
	if c.ClaudeAiOauth != nil {
		if t := str(c.ClaudeAiOauth.AccessToken); t != "" {
			return t, str(c.ClaudeAiOauth.SubscriptionType)
		}
	}
	return str(c.AccessToken), ""
}

func readClaudeOAuthToken() (token, subscription string) {
	if raw := readKeychainPassword("Claude Code-credentials"); raw != "" {
		var creds claudeOAuthCreds
		if json.Unmarshal([]byte(raw), &creds) == nil {
			if t, sub := creds.token(); t != "" {
				return t, sub
			}
		} else {
			return raw, ""
		}
	}
	var creds claudeOAuthCreds
	if path := ClaudeCredentialsPath(); path != "" && readJSONFile(path, &creds) {
		return creds.token()
	}
	return "", ""
}

type claudeRateWindow struct {
	Utilization *float64 `json:"utilization"`
	ResetsAt    string   `json:"resets_at"`
	DisplayName string   `json:"display_name"`
}

type claudeOAuthUsage struct {
	FiveHour       *claudeRateWindow  `json:"five_hour"`
	SevenDay       *claudeRateWindow  `json:"seven_day"`
	SevenDayOpus   *claudeRateWindow  `json:"seven_day_opus"`
	SevenDaySonnet *claudeRateWindow  `json:"seven_day_sonnet"`
	ModelScoped    []claudeRateWindow `json:"model_scoped"`
	ExtraUsage     *struct {
		IsEnabled    bool     `json:"is_enabled"`
		Utilization  *float64 `json:"utilization"`
		UsedCredits  *float64 `json:"used_credits"`
		MonthlyLimit *float64 `json:"monthly_limit"`
		Currency     string   `json:"currency"`
	} `json:"extra_usage"`
	SubscriptionType string `json:"subscription_type"`
}

// claudeResetLabel: "Jun 27, 7:39 AM" in local time.
func claudeResetLabel(iso string) string {
	ms := parseTS(iso)
	if ms <= 0 {
		return ""
	}
	return time.UnixMilli(ms).Local().Format("Jan 2, 3:04 PM")
}

func claudeWindow(label string, w *claudeRateWindow, kind WindowKind, scoped bool) *Window {
	if w == nil || w.Utilization == nil {
		return nil
	}
	return &Window{
		Label:       label,
		UsedPercent: clampPct(math.Round(*w.Utilization)),
		ResetsAt:    claudeResetLabel(w.ResetsAt),
		Kind:        kind,
		Scoped:      scoped,
	}
}

func formatMoney(cents float64, currency string) string {
	amount := cents / 100
	code := strings.ToUpper(strings.TrimSpace(currency))
	if code == "" || code == "USD" {
		return fmt.Sprintf("$%.2f", amount)
	}
	return fmt.Sprintf("%.2f %s", amount, code)
}

func (u claudeOAuthUsage) windows() []Window {
	var out []Window
	add := func(w *Window) {
		if w != nil {
			out = append(out, *w)
		}
	}
	add(claudeWindow("Current session", u.FiveHour, WindowKindSession, false))
	add(claudeWindow("Current week (all models)", u.SevenDay, WindowKindWeekly, false))
	// The server's own per-model rows when it sends them; the two fixed ones
	// are what older answers carry instead.
	if len(u.ModelScoped) > 0 {
		for i := range u.ModelScoped {
			row := u.ModelScoped[i]
			add(claudeWindow("Current week ("+row.DisplayName+")", &row, WindowKindWeekly, true))
		}
	} else {
		add(claudeWindow("Current week (Opus)", u.SevenDayOpus, WindowKindWeekly, true))
		add(claudeWindow("Current week (Sonnet)", u.SevenDaySonnet, WindowKindWeekly, true))
	}
	if x := u.ExtraUsage; x != nil && x.IsEnabled && x.Utilization != nil {
		w := Window{Label: "Extra usage", UsedPercent: clampPct(math.Round(*x.Utilization)), Kind: WindowKindExtra}
		if x.UsedCredits != nil && x.MonthlyLimit != nil {
			w.Detail = formatMoney(*x.UsedCredits, x.Currency) + " of " + formatMoney(*x.MonthlyLimit, x.Currency) + " this month"
		}
		out = append(out, w)
	}
	return out
}

func claudePlanNote(sub string) string {
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return ""
	}
	if name, ok := claudePlanNames[sub]; ok {
		sub = name
	}
	return sub + " plan"
}

func fetchClaudeOAuthLimits() *Limits {
	token, sub := readClaudeOAuthToken()
	if token == "" {
		return nil
	}
	key := tokenKey(token)
	if claudeOAuthBackoff.blocked(key) {
		return nil
	}
	res := fetchJSONDetailed(claudeOAuthUsageURL, httpRequest{
		headers: map[string]string{
			"Authorization":  "Bearer " + token,
			"anthropic-beta": "oauth-2025-04-20",
			"User-Agent":     "claude-code/2.1.0",
			"Accept":         "application/json",
		},
		timeout: oauthTimeout,
	})
	claudeOAuthBackoff.note(key, res)
	if !res.ok {
		return nil
	}
	var usage claudeOAuthUsage
	if json.Unmarshal(res.body, &usage) != nil {
		return nil
	}
	windows := usage.windows()
	if len(windows) == 0 {
		return nil
	}
	if usage.SubscriptionType != "" {
		sub = usage.SubscriptionType
	}
	return &Limits{Windows: windows, Source: "live", Note: claudePlanNote(sub)}
}
