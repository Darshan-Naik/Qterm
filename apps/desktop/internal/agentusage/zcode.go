package agentusage

import (
	"fmt"
	"strings"
)

const zcodeQuotaURL = "https://api.z.ai/api/monitor/usage/quota/limit"

type zcodeRow struct {
	Type          any `json:"type"`
	Label         any `json:"label"`
	Name          any `json:"name"`
	Unit          any `json:"unit"`
	Number        any `json:"number"`
	Percentage    any `json:"percentage"`
	UsedPercent   any `json:"usedPercent"`
	UsedPercent2  any `json:"used_percent"`
	Usage         any `json:"usage"`
	CurrentValue  any `json:"currentValue"`
	Total         any `json:"total"`
	NextResetTime any `json:"nextResetTime"`
	ResetTime     any `json:"resetTime"`
	ResetsAt      any `json:"resetsAt"`
}

func zcodeLabel(row zcodeRow) string {
	if l := firstStr(row.Label, row.Name); l != "" {
		return l
	}
	typ := strings.ToUpper(str(row.Type))
	n, _ := num(row.Number)
	unit, _ := num(row.Unit)
	switch typ {
	case "TOKENS_LIMIT":
		if n > 0 && unit == 3 {
			return fmt.Sprintf("%gh token limit", n)
		}
		if n > 0 && unit == 6 {
			return fmt.Sprintf("%gw token limit", n)
		}
		return "Token limit"
	case "TIME_LIMIT":
		return "Monthly MCP limit"
	case "":
		return "Quota limit"
	}
	return strings.ToLower(strings.ReplaceAll(typ, "_", " "))
}

// zcodeKind: token limits come sized in hours (unit 3) or weeks (unit 6); the
// time limit is the monthly MCP allowance, which only bounds tool calls.
func zcodeKind(row zcodeRow) (WindowKind, bool) {
	unit, _ := num(row.Unit)
	switch strings.ToUpper(strings.TrimSpace(str(row.Type))) {
	case "TOKENS_LIMIT":
		switch unit {
		case 3:
			return WindowKindSession, false
		case 6:
			return WindowKindWeekly, false
		}
	case "TIME_LIMIT":
		return WindowKindMonthly, true
	}
	return "", false
}

func fetchZCodeLimits() *Limits {
	key := userEnv("ZAI_API_KEY")
	if key == "" {
		return nil
	}
	var data struct {
		Success any `json:"success"`
		Data    *struct {
			Limits []zcodeRow `json:"limits"`
		} `json:"data"`
		Limits []zcodeRow `json:"limits"`
	}
	if !fetchJSON(zcodeQuotaURL, httpRequest{headers: map[string]string{
		"Authorization": "Bearer " + key,
		"Accept":        "application/json",
	}}, &data) || data.Success == false {
		return nil
	}
	rows := data.Limits
	if data.Data != nil && len(data.Data.Limits) > 0 {
		rows = data.Data.Limits
	}
	var windows []Window
	for _, row := range rows {
		pct, ok := firstNum(row.Percentage, row.UsedPercent, row.UsedPercent2)
		if !ok {
			used, okU := firstNum(row.CurrentValue, row.Usage)
			total, okT := num(row.Total)
			if okU && okT && total > 0 {
				pct, ok = used/total*100, true
			}
		}
		if !ok {
			continue
		}
		kind, scoped := zcodeKind(row)
		windows = append(windows, pctWindow(zcodeLabel(row), pct, firstPresent(row.NextResetTime, row.ResetTime, row.ResetsAt)).tagged(kind, scoped))
	}
	return liveLimitsOf(windows, "")
}
