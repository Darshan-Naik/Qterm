package agentusage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	copilotCacheMaxAge = 7 * 24 * time.Hour
	copilotGHTimeout   = 6 * time.Second
)

// CopilotConfigPath is where the Copilot CLI records who is signed in.
func CopilotConfigPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".copilot", "config.json")
}

func copilotCachePath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Library", "Caches", "copilot", "copilot-user-cache.json")
}

type copilotQuota struct {
	Entitlement      any `json:"entitlement"`
	Remaining        any `json:"remaining"`
	PercentRemaining any `json:"percent_remaining"`
	Unlimited        any `json:"unlimited"`
	HasQuota         any `json:"has_quota"`
}

type copilotUser struct {
	Login          any `json:"login"`
	CopilotPlan    any `json:"copilot_plan"`
	AccessTypeSKU  any `json:"access_type_sku"`
	QuotaResetUTC  any `json:"quota_reset_date_utc"`
	QuotaResetDate any `json:"quota_reset_date"`
	QuotaSnapshots *struct {
		Premium     *copilotQuota `json:"premium_interactions"`
		Chat        *copilotQuota `json:"chat"`
		Completions *copilotQuota `json:"completions"`
	} `json:"quota_snapshots"`
}

type copilotLogin struct {
	login string
	host  string
}

func readCopilotLogin() (copilotLogin, bool) {
	var cfg map[string]any
	if !readJSONFile(CopilotConfigPath(), &cfg) {
		return copilotLogin{}, false
	}
	candidate := firstPresent(cfg["lastLoggedInUser"], cfg["last_logged_in_user"])
	if s := str(candidate); s != "" {
		return copilotLogin{login: s}, true
	}
	if obj, ok := candidate.(map[string]any); ok {
		if l := str(obj["login"]); l != "" {
			return copilotLogin{login: l, host: str(obj["host"])}, true
		}
	}
	if users, ok := cfg["logged_in_users"].([]any); ok && len(users) > 0 {
		if obj, ok := users[0].(map[string]any); ok {
			if l := str(obj["login"]); l != "" {
				return copilotLogin{login: l, host: str(obj["host"])}, true
			}
		}
	}
	return copilotLogin{}, false
}

func readCopilotCache() (copilotUser, bool) {
	path := copilotCachePath()
	st, err := os.Stat(path)
	if err != nil || time.Since(st.ModTime()) > copilotCacheMaxAge {
		return copilotUser{}, false
	}
	var u copilotUser
	return u, readJSONFile(path, &u)
}

func fetchCopilotViaGH(host string) (copilotUser, bool) {
	gh := userLookPath("gh")
	if gh == "" {
		return copilotUser{}, false
	}
	args := []string{"api", "/copilot_internal/user"}
	if host != "" && host != "github.com" {
		args = append(args, "--hostname", host)
	}
	out, ok := runCommandWithTimeout(gh, args, copilotGHTimeout)
	if !ok || len(out) == 0 {
		return copilotUser{}, false
	}
	var u copilotUser
	return u, json.Unmarshal(out, &u) == nil
}

func copilotUsedPercent(q *copilotQuota, premium bool) (float64, bool) {
	if q == nil {
		return 0, false
	}
	if q.Unlimited == true {
		if premium && q.HasQuota == false {
			return 100, true
		}
		return 0, true
	}
	ent, hasEnt := num(q.Entitlement)
	if hasEnt && ent == 0 {
		return 0, false
	}
	if pr, ok := num(q.PercentRemaining); ok {
		return 100 - pr, true
	}
	if rem, ok := num(q.Remaining); ok && hasEnt && ent > 0 {
		return (ent - rem) / ent * 100, true
	}
	return 0, false
}

func mapCopilotLimits(u copilotUser, source string) *Limits {
	s := u.QuotaSnapshots
	if s == nil {
		return nil
	}
	reset := firstPresent(u.QuotaResetUTC, u.QuotaResetDate)
	var windows []Window
	if v, ok := copilotUsedPercent(s.Premium, true); ok {
		windows = append(windows, pctWindow("Premium requests", v, reset).tagged(WindowKindMonthly, false))
	}
	if v, ok := copilotUsedPercent(s.Chat, false); ok {
		// Chat and completions are editor quotas; the agent spends premium requests.
		windows = append(windows, pctWindow("Chat", v, reset).tagged(WindowKindMonthly, true))
	}
	if v, ok := copilotUsedPercent(s.Completions, false); ok {
		windows = append(windows, pctWindow("Completions", v, reset).tagged(WindowKindMonthly, true))
	}
	if len(windows) == 0 {
		return nil
	}
	note := str(u.CopilotPlan)
	if str(u.AccessTypeSKU) == "free_limited_copilot" {
		note = "Free plan"
	}
	return &Limits{Windows: windows, Source: source, Note: note}
}

// fetchCopilotLimits asks GitHub through the gh CLI, checking the answer is
// for the account the Copilot CLI is signed in as, and falls back to the
// Copilot CLI's own cached copy.
func fetchCopilotLimits() *Limits {
	login, hasLogin := readCopilotLogin()
	cached, hasCache := readCopilotCache()
	expected := login.login
	if !hasLogin && hasCache {
		expected = str(cached.Login)
	}
	if expected == "" {
		return nil
	}
	if viaGH, ok := fetchCopilotViaGH(login.host); ok {
		ghLogin := str(viaGH.Login)
		if ghLogin == "" || strings.EqualFold(ghLogin, expected) {
			if l := mapCopilotLimits(viaGH, "live"); l != nil {
				return l
			}
		}
	}
	if hasCache {
		return mapCopilotLimits(cached, "cached")
	}
	return nil
}
