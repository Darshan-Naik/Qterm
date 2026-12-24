package agentusage

import (
	"context"
	"os"
	"regexp"
	"strings"
)

const kimiUsageURL = "https://api.kimi.com/coding/v1/usages"

var kimiAccountRE = regexp.MustCompile(`(?:token_name|oauth_key)\s*=\s*["']([^"']+)["']`)

func kimiLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	token, found := kimiToken(m)
	if token == "" {
		if found {
			return nil, errBlocked // only expired logins: the CLI renews them
		}
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: kimiUsageURL, token: token})
	if err != nil {
		return nil, err
	}
	var windows []Window
	add := func(label, kind string, detail fields) {
		if _, said := detail.number("used"); !said {
			limit, ok1 := detail.number("limit")
			left, ok2 := detail.number("remaining")
			if ok1 && ok2 {
				detail = fields{"limit": limit, "used": limit - left, "resetTime": detail["resetTime"], "resetAt": detail["resetAt"]}
			}
		}
		if used, ok := detail.usedPercent(); ok {
			windows = append(windows, Window{Label: label, UsedPercent: used, ResetsAt: detail.reset("resetTime", "resetAt"), Kind: kind})
		}
	}
	for _, entry := range doc.list("limits") {
		minutes := kimiMinutes(entry.object("window"))
		kind := kindForMinutes(minutes)
		label := "Session limit"
		if kind == "" {
			kind = KindSession // an unsized window is the rolling session one
		} else {
			label = codexWindowLabel(minutes)
		}
		add(label, kind, entry.object("detail"))
	}
	add("Weekly limit", KindWeekly, doc.object("usage"))
	month := doc.object("usages").object("limit_month_total")
	if ratio, ok := month.number("used_ratio"); ok {
		windows = append(windows, Window{Label: "Monthly limit", UsedPercent: percent(ratio * 100), ResetsAt: month.reset("reset_time"), Kind: KindMonthly})
	}
	return limitsOf(windows, ""), nil
}

func kimiMinutes(window fields) float64 {
	n, _ := window.number("duration")
	switch unit := strings.ToUpper(window.text("timeUnit")); {
	case strings.Contains(unit, "MINUTE"):
		return n
	case strings.Contains(unit, "HOUR"):
		return n * 60
	case strings.Contains(unit, "DAY"):
		return n * dayMinutes
	}
	return 0
}

// kimiToken is the login in use, else any that still works. found says there
// was one at all.
func kimiToken(m *Machine) (token string, found bool) {
	for _, home := range []string{".kimi-code", ".kimi"} {
		files := listFiles(m.path(home, "credentials"), func(name string) bool { return strings.HasSuffix(name, ".json") })
		names := []string{}
		if b, err := os.ReadFile(m.path(home, "config.toml")); err == nil {
			if match := kimiAccountRE.FindSubmatch(b); match != nil {
				names = append(names, string(match[1])+".json")
			}
		}
		for _, f := range files {
			names = append(names, strings.TrimPrefix(f, m.path(home, "credentials")+"/"))
		}
		for _, name := range names {
			creds := m.readJSON(home, "credentials", name)
			if creds.text("access_token") == "" {
				continue
			}
			found = true
			if !expired(creds, "expires_at") {
				return creds.text("access_token"), true
			}
		}
	}
	return "", found
}
