package agentusage

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const miniMaxUsageURL = "https://platform.minimax.io/v1/api/openplatform/coding_plan/remains"

func miniMaxLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	key := m.env("MINIMAX_API_KEY")
	if key == "" {
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: miniMaxUsageURL, token: key})
	if err != nil {
		return nil, err
	}
	if code, ok := doc.object("base_resp").number("status_code"); ok && code != 0 {
		return nil, fmt.Errorf("the usage service answered with code %.0f", code)
	}
	rows := doc.list("model_remains")
	if len(rows) == 0 {
		return nil, nil
	}
	row := rows[0]
	for _, r := range rows {
		if strings.EqualFold(r.text("model_name"), "general") {
			row = r
		}
	}
	var windows []Window
	for _, w := range []struct{ label, kind, prefix, end, left string }{
		{"5h limit", KindSession, "current_interval_", "end_time", "remains_time"},
		{"Weekly limit", KindWeekly, "current_weekly_", "weekly_end_time", "weekly_remains_time"},
	} {
		used, ok := miniMaxUsed(row, w.prefix)
		if !ok {
			continue
		}
		resets := row.reset(w.end)
		if left, ok := row.number(w.left); resets.label == "" && ok && left > 0 {
			resets = until(time.Duration(left) * time.Millisecond)
		}
		windows = append(windows, Window{Label: w.label, UsedPercent: used, Kind: w.kind}.resets(resets))
	}
	return limitsOf(windows, ""), nil
}

func miniMaxUsed(row fields, prefix string) (float64, bool) {
	if left, ok := row.number(prefix + "remaining_percent"); ok && left >= 0 {
		return percent(100 - left), true
	}
	used, ok := row.number(prefix + "used_percent")
	if !ok || used < 0 {
		return 0, false
	}
	total, ok := row.number(prefix + "total_percent")
	if !ok || total <= 0 {
		total = 100
	}
	return percent(used / total * 100), true
}
