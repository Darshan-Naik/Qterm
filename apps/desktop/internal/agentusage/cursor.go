package agentusage

import (
	"os"
	"path/filepath"
)

const cursorUsageURL = "https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage"

func cursorAuthPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".cursor", "auth.json")
}

func readCursorToken() string {
	if t := readKeychainPassword("cursor-access-token"); t != "" {
		return t
	}
	var auth struct {
		AccessToken  any `json:"accessToken"`
		AccessToken2 any `json:"access_token"`
	}
	if !readJSONFile(cursorAuthPath(), &auth) {
		return ""
	}
	return firstStr(auth.AccessToken, auth.AccessToken2)
}

func fetchCursorLimits() *Limits {
	token := readCursorToken()
	if token == "" {
		return nil
	}
	var data struct {
		BillingCycleEnd any `json:"billingCycleEnd"`
		PlanUsage       *struct {
			Enabled          any `json:"enabled"`
			Used             any `json:"used"`
			Limit            any `json:"limit"`
			TotalPercentUsed any `json:"totalPercentUsed"`
			AutoPercentUsed  any `json:"autoPercentUsed"`
			APIPercentUsed   any `json:"apiPercentUsed"`
		} `json:"planUsage"`
	}
	ok := fetchJSON(cursorUsageURL, httpRequest{
		method: "POST",
		headers: map[string]string{
			"Authorization":            "Bearer " + token,
			"Content-Type":             "application/json",
			"connect-protocol-version": "1",
			"x-cursor-client-type":     "cli",
		},
		body: "{}",
	}, &data)
	plan := data.PlanUsage
	if !ok || plan == nil || plan.Enabled == false {
		return nil
	}
	var windows []Window
	overall, has := num(plan.TotalPercentUsed)
	if !has {
		used, okU := num(plan.Used)
		limit, okL := num(plan.Limit)
		if okU && okL && limit > 0 {
			overall, has = used/limit*100, true
		}
	}
	if has {
		windows = append(windows, pctWindow("Overall", overall, data.BillingCycleEnd).tagged(WindowKindMonthly, false))
	}
	if v, ok := num(plan.AutoPercentUsed); ok {
		windows = append(windows, pctWindow("Auto / Cursor", v, data.BillingCycleEnd).tagged(WindowKindMonthly, true))
	}
	if v, ok := num(plan.APIPercentUsed); ok {
		windows = append(windows, pctWindow("API models", v, data.BillingCycleEnd).tagged(WindowKindMonthly, true))
	}
	return liveLimitsOf(windows, "")
}
