package agentusage

import (
	"context"
	"fmt"
	"strings"
)

const zcodeQuotaURL = "https://api.z.ai/api/monitor/usage/quota/limit"

func zcodeLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	key := m.env("ZAI_API_KEY")
	if key == "" {
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: zcodeQuotaURL, token: key})
	if err != nil {
		return nil, err
	}
	if doc["success"] == false {
		return nil, fmt.Errorf("the usage service turned the request down")
	}
	rows := doc.object("data").list("limits")
	if rows == nil {
		rows = doc.list("limits")
	}
	var windows []Window
	for _, row := range rows {
		used, ok := row.usedPercent("percentage", "usedPercent", "used_percent")
		if !ok {
			now, ok1 := row.number("currentValue", "usage")
			total, ok2 := row.number("total")
			if !ok1 || !ok2 || total <= 0 {
				continue
			}
			used = percent(now / total * 100)
		}
		w := Window{UsedPercent: used, ResetsAt: row.reset("nextResetTime", "resetTime", "resetsAt")}
		w.Label, w.Kind, w.Scoped = zcodeWindow(row)
		windows = append(windows, w)
	}
	return limitsOf(windows, ""), nil
}

// zcodeWindow: token limits come sized in hours (unit 3) or weeks (unit 6);
// the time limit is the monthly tool allowance, which bounds only tool calls.
func zcodeWindow(row fields) (label, kind string, scoped bool) {
	size, _ := row.number("number")
	unit, _ := row.number("unit")
	switch what := strings.ToUpper(row.text("type")); what {
	case "TOKENS_LIMIT":
		label = "Token limit"
		switch {
		case unit == 3:
			kind = KindSession
			if size > 0 {
				label = fmt.Sprintf("%.0fh token limit", size)
			}
		case unit == 6:
			kind = KindWeekly
			if size > 0 {
				label = fmt.Sprintf("%.0fw token limit", size)
			}
		}
	case "TIME_LIMIT":
		label, kind, scoped = "Monthly MCP limit", KindMonthly, true
	case "":
		label = "Quota limit"
	default:
		label = strings.ToLower(strings.ReplaceAll(what, "_", " "))
	}
	if own := row.text("label", "name"); own != "" {
		label = own
	}
	return label, kind, scoped
}
