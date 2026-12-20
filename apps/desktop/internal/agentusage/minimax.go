package agentusage

import (
	"strings"
	"time"
)

const miniMaxRemainsURL = "https://platform.minimax.io/v1/api/openplatform/coding_plan/remains"

func miniMaxUsedPercent(remaining, used, total any) (float64, bool) {
	if r, ok := num(remaining); ok && r >= 0 {
		return 100 - r, true
	}
	u, ok := num(used)
	if !ok || u < 0 {
		return 0, false
	}
	t, ok := num(total)
	if !ok {
		t = 100
	}
	if t < 0 {
		return 0, false
	}
	if t == 0 {
		t = 100
	}
	return u / t * 100, true
}

// miniMaxReset: an end time, or `remains_time` (ms left in the window).
func miniMaxReset(endTime, remainsTime any) string {
	if end, ok := num(endTime); ok && end > 0 {
		return formatResetAny(end, 0)
	}
	if rem, ok := num(remainsTime); ok && rem > 0 {
		ms := rem
		if rem <= 1e8 {
			ms = float64(time.Now().UnixMilli()) + rem
		}
		return formatResetAny(ms, 0)
	}
	return ""
}

func fetchMiniMaxLimits() *Limits {
	key := userEnv("MINIMAX_API_KEY")
	if key == "" {
		return nil
	}
	type item struct {
		ModelName         any `json:"model_name"`
		IntervalRemaining any `json:"current_interval_remaining_percent"`
		IntervalUsed      any `json:"current_interval_used_percent"`
		IntervalTotal     any `json:"current_interval_total_percent"`
		EndTime           any `json:"end_time"`
		RemainsTime       any `json:"remains_time"`
		WeeklyRemaining   any `json:"current_weekly_remaining_percent"`
		WeeklyUsed        any `json:"current_weekly_used_percent"`
		WeeklyTotal       any `json:"current_weekly_total_percent"`
		WeeklyEndTime     any `json:"weekly_end_time"`
		WeeklyRemainsTime any `json:"weekly_remains_time"`
	}
	var data struct {
		BaseResp *struct {
			StatusCode any `json:"status_code"`
		} `json:"base_resp"`
		ModelRemains []item `json:"model_remains"`
	}
	if !fetchJSON(miniMaxRemainsURL, httpRequest{headers: map[string]string{
		"Authorization": "Bearer " + key,
		"Accept":        "application/json",
	}}, &data) {
		return nil
	}
	if data.BaseResp != nil && data.BaseResp.StatusCode != nil {
		if code, ok := num(data.BaseResp.StatusCode); !ok || code != 0 {
			return nil
		}
	}
	if len(data.ModelRemains) == 0 {
		return nil
	}
	sel := data.ModelRemains[0]
	for _, it := range data.ModelRemains {
		if strings.EqualFold(str(it.ModelName), "general") {
			sel = it
			break
		}
	}
	var windows []Window
	if pct, ok := miniMaxUsedPercent(sel.IntervalRemaining, sel.IntervalUsed, sel.IntervalTotal); ok {
		windows = append(windows, Window{Label: "5h limit", UsedPercent: clampPct(pct), ResetsAt: miniMaxReset(sel.EndTime, sel.RemainsTime), Kind: WindowKindSession})
	}
	if pct, ok := miniMaxUsedPercent(sel.WeeklyRemaining, sel.WeeklyUsed, sel.WeeklyTotal); ok {
		windows = append(windows, Window{Label: "Weekly limit", UsedPercent: clampPct(pct), ResetsAt: miniMaxReset(sel.WeeklyEndTime, sel.WeeklyRemainsTime), Kind: WindowKindWeekly})
	}
	return liveLimitsOf(windows, "")
}
