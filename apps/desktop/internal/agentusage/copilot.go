package agentusage

import (
	"context"
	"math"
	"os"
	"strings"
	"time"
)

const (
	copilotTimeout = 6 * time.Second
	copilotStale   = 7 * 24 * time.Hour
)

// copilotLimits asks GitHub through `gh`, which has a login of its own, and
// takes the answer only when it is for the account Copilot is signed in to.
// The CLI's own saved copy stands in when that fails.
func copilotLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	login, host := copilotAccount(m.readJSON(".copilot", "config.json"))
	var saved fields
	if st, err := os.Stat(m.path("Library", "Caches", "copilot", "copilot-user-cache.json")); err == nil && time.Since(st.ModTime()) < copilotStale {
		saved = m.readJSON("Library", "Caches", "copilot", "copilot-user-cache.json")
	}
	if login == "" {
		login = saved.text("login")
	}
	if login == "" {
		return nil, nil
	}
	args := []string{"api", "/copilot_internal/user"}
	if host != "" && host != "github.com" && host != "https://github.com" {
		args = append(args, "--hostname", strings.TrimPrefix(host, "https://"))
	}
	doc, err := m.askCLI(ctx, copilotTimeout, "gh", args...)
	if err == nil && (doc.text("login") == "" || strings.EqualFold(doc.text("login"), login)) {
		return copilotWindows(doc), nil
	}
	if limits := copilotWindows(saved); limits != nil {
		limits.Source = "cached"
		return limits, nil
	}
	return nil, err
}

func copilotAccount(doc fields) (login, host string) {
	if who := doc.object("lastLoggedInUser", "last_logged_in_user"); who != nil {
		return who.text("login"), who.text("host")
	}
	if who := doc.text("lastLoggedInUser", "last_logged_in_user"); who != "" {
		return who, ""
	}
	if users := doc.list("logged_in_users"); len(users) > 0 {
		return users[0].text("login"), users[0].text("host")
	}
	return "", ""
}

func copilotWindows(doc fields) *Limits {
	quotas := doc.object("quota_snapshots")
	resets := doc.reset("quota_reset_date_utc", "quota_reset_date")
	var windows []Window
	for _, q := range []struct {
		label, key string
		scoped     bool
	}{
		{"Premium requests", "premium_interactions", false},
		// Editor quotas; the agent spends premium requests.
		{"Chat", "chat", true},
		{"Completions", "completions", true},
	} {
		if used, ok := copilotUsed(quotas.object(q.key), !q.scoped); ok {
			windows = append(windows, Window{Label: q.label, UsedPercent: used, ResetsAt: resets, Kind: KindMonthly, Scoped: q.scoped})
		}
	}
	note := planNote(doc.text("copilot_plan"))
	if doc.text("access_type_sku") == "free_limited_copilot" {
		note = "Free plan"
	}
	return limitsOf(windows, note)
}

func copilotUsed(quota fields, premium bool) (float64, bool) {
	if quota == nil {
		return 0, false
	}
	if quota["unlimited"] == true {
		if premium && quota["has_quota"] == false {
			return 100, true
		}
		return 0, true
	}
	size, sized := quota.number("entitlement")
	if sized && size == 0 {
		return 0, false
	}
	if left, ok := quota.number("percent_remaining"); ok {
		return percent(100 - left), true
	}
	left, ok := quota.number("remaining")
	if !ok || !sized {
		return 0, false
	}
	return percent(math.Max(0, size-left) / size * 100), true
}
