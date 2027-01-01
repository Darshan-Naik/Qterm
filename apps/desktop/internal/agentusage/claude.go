package agentusage

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"qterm/internal/agentcli/cli/claude"
)

const (
	claudeUsageURL = "https://api.anthropic.com/api/oauth/usage"
	// The CLI calls the API too, and takes its time.
	claudeCLITimeout = 25 * time.Second
)

func scanClaude(r *Report, m *Machine) { scanTranscripts(r, m.path(".claude", "projects")) }

func scanTranscripts(r *Report, root string) {
	scanFiles(r, listJSONL(root), parseClaudeTranscriptFile)
}

func parseClaudeTranscriptFile(file string) ([]usageRec, bool) {
	var recs []usageRec
	ok := jsonLines(file, `"assistant"`, func(line []byte, row fields) {
		msg := row.object("message")
		if row.text("type") != "assistant" || msg == nil {
			return
		}
		rec := msg.object("usage").tokens()
		if rec.total() == 0 {
			return
		}
		rec.model, rec.tsMs = msg.text("model"), row.at("timestamp")
		// One reply is written once per block it holds, all with its usage.
		if rec.key = msg.text("id") + ":" + row.text("requestId"); rec.key == ":" {
			rec.key = string(line)
		}
		recs = append(recs, rec)
	})
	return recs, ok
}

// claudeLimits asks the account's usage endpoint with the CLI's own login,
// and the CLI itself where there is none it can use: for the same data, or
// for its written report when it is too old to give that.
func claudeLimits(ctx context.Context, m *Machine, ref AdapterRef) (*Limits, error) {
	if token, plan := claudeLogin(ctx, m); token != "" {
		doc, err := m.ask(ctx, request{url: claudeUsageURL, token: token, headers: map[string]string{
			"anthropic-beta": "oauth-2025-04-20", "User-Agent": "claude-code/2.1.0",
		}})
		if err == nil {
			if named := doc.text("subscription_type"); named != "" {
				plan = named
			}
			return limitsOf(claudeWindows(doc), planNote(plan)), nil
		}
	}
	if ref.Path == "" {
		return nil, nil
	}
	if doc, err := askClaude(ctx, m, ref.Path); err == nil {
		// Signed out, or an account with no plan, says so with no limits.
		return limitsOf(claudeWindows(doc.object("rate_limits")), planNote(doc.text("subscription_type"))), nil
	}
	ctx, cancel := context.WithTimeout(ctx, claudeCLITimeout)
	defer cancel()
	out, err := m.Run(ctx, ref.Path, "-p", "/usage", "--output-format", "text")
	if err != nil {
		return nil, err
	}
	return parseClaudeReport(string(out)), nil
}

func askClaude(ctx context.Context, m *Machine, bin string) (fields, error) {
	done, err := m.turn(ctx)
	if err != nil {
		return nil, err
	}
	defer done()
	ctx, cancel := context.WithTimeout(ctx, claudeCLITimeout)
	defer cancel()
	return claude.ReadPlanUsage(ctx, bin, m.Account)
}

func claudeLogin(ctx context.Context, m *Machine) (token, plan string) {
	read := func(doc fields) (string, string) {
		oauth := doc.object("claudeAiOauth")
		if token := oauth.text("accessToken"); token != "" {
			return token, oauth.text("subscriptionType")
		}
		return doc.text("accessToken"), ""
	}
	if raw := m.Keychain(ctx, "Claude Code-credentials"); raw != "" {
		var doc fields
		if json.Unmarshal([]byte(raw), &doc) != nil {
			return raw, "" // the bare token
		}
		if token, plan = read(doc); token != "" {
			return token, plan
		}
	}
	return read(readJSONFile(filepath.Join(m.dir("CLAUDE_CONFIG_DIR", ".claude"), ".credentials.json")))
}

func claudeWindows(doc fields) []Window {
	var out []Window
	add := func(label, kind string, scoped bool, w fields) {
		used, ok := w.number("utilization")
		if !ok {
			return
		}
		out = append(out, Window{Label: label, UsedPercent: percent(used), Kind: kind, Scoped: scoped}.resets(claudeReset(w)))
	}
	add("Current session", KindSession, false, doc.object("five_hour"))
	add("Current week (all models)", KindWeekly, false, doc.object("seven_day"))
	// The server's own per-model rows when it sends them; the two fixed ones
	// are what older answers carry instead.
	if rows := doc.list("model_scoped"); len(rows) > 0 {
		for _, row := range rows {
			add("Current week ("+row.text("display_name")+")", KindWeekly, true, row)
		}
	} else {
		add("Current week (Opus)", KindWeekly, true, doc.object("seven_day_opus"))
		add("Current week (Sonnet)", KindWeekly, true, doc.object("seven_day_sonnet"))
	}
	extra := doc.object("extra_usage")
	used, ok := extra.number("utilization")
	if on, _ := extra["is_enabled"].(bool); !on || !ok {
		return out
	}
	w := Window{Label: "Extra usage", UsedPercent: percent(used), Kind: KindExtra}
	spent, ok1 := extra.number("used_credits")
	cap, ok2 := extra.number("monthly_limit")
	if ok1 && ok2 {
		// Amounts are in the currency's smallest unit.
		w.Detail = fmt.Sprintf("%s of %s this month", money(spent/100, extra.text("currency")), money(cap/100, extra.text("currency")))
	}
	return append(out, w)
}

// claudeReset gives the day and the time, as the CLI's own report does.
func claudeReset(w fields) resetTime {
	at := w.at("resets_at")
	if at == 0 {
		return resetTime{}
	}
	return resetTime{label: time.UnixMilli(at).Format("Jan 2, 3:04 PM"), ms: at}
}

func money(amount float64, currency string) string {
	if code := strings.ToUpper(currency); code != "" && code != "USD" {
		return fmt.Sprintf("%.2f %s", amount, code)
	}
	return fmt.Sprintf("$%.2f", amount)
}

var (
	ansiRE   = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)
	windowRE = regexp.MustCompile(`(?i)^(.+?):\s*(\d+)%\s*used(?:\s*[·•]\s*resets\s*(.+?))?\s*$`)
	tzRE     = regexp.MustCompile(`\s*\([^)]*\)\s*$`)
	noteRE   = regexp.MustCompile(`(?i)subscription|api|credit|plan`)
)

// parseClaudeReport reads the windows out of the CLI's `/usage` text.
func parseClaudeReport(out string) *Limits {
	var windows []Window
	note := ""
	for _, raw := range strings.Split(ansiRE.ReplaceAllString(out, ""), "\n") {
		line := strings.TrimSpace(raw)
		m := windowRE.FindStringSubmatch(line)
		if m == nil {
			if note == "" && noteRE.MatchString(line) {
				note = line
			}
			continue
		}
		used, _ := strconv.ParseFloat(m[2], 64)
		w := Window{
			Label:       strings.TrimSpace(m[1]),
			UsedPercent: clampPct(used),
			ResetsAt:    strings.TrimSpace(tzRE.ReplaceAllString(strings.TrimSpace(m[3]), "")),
		}
		w.Kind, w.Scoped = claudeKind(w.Label)
		windows = append(windows, w)
	}
	return limitsOf(windows, note)
}

// claudeKind reads what a window measures off its name: "Current session",
// "Current week (all models)", "Current week (Opus)", "Extra usage".
func claudeKind(label string) (kind string, scoped bool) {
	lower := strings.ToLower(label)
	switch {
	case strings.Contains(lower, "extra"):
		return KindExtra, false
	case strings.Contains(lower, "session"):
		return KindSession, false
	case strings.Contains(lower, "week"):
		return KindWeekly, strings.Contains(lower, "(") && !strings.Contains(lower, "all models")
	}
	return "", false
}
