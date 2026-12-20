package agentusage

import (
	"os"
	"path/filepath"
)

const grokBillingURL = "https://cli-chat-proxy.grok.com/v1/billing?format=credits"

// GrokAuthPath is where the Grok CLI keeps its login.
func GrokAuthPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".grok", "auth.json")
}

type grokMoney struct {
	Val any `json:"val"`
}

type grokBillingConfig struct {
	CreditUsagePercent any `json:"creditUsagePercent"`
	BillingPeriodEnd   any `json:"billingPeriodEnd"`
	CurrentPeriod      *struct {
		End any `json:"end"`
	} `json:"currentPeriod"`
	MonthlyLimit *grokMoney `json:"monthlyLimit"`
	Used         *grokMoney `json:"used"`
}

func fetchGrokLimits() *Limits {
	var auth struct {
		AccessToken  any `json:"accessToken"`
		AccessToken2 any `json:"access_token"`
		Token        any `json:"token"`
		UserID       any `json:"userId"`
		UserID2      any `json:"user_id"`
	}
	if !readJSONFile(GrokAuthPath(), &auth) {
		return nil
	}
	token := firstStr(auth.AccessToken, auth.AccessToken2, auth.Token)
	if token == "" {
		return nil
	}
	headers := map[string]string{
		"Authorization":    "Bearer " + token,
		"X-XAI-Token-Auth": "xai-grok-cli",
		"Accept":           "application/json",
	}
	if uid := firstStr(auth.UserID, auth.UserID2); uid != "" {
		headers["x-userid"] = uid
	}
	var data struct {
		grokBillingConfig
		BillingConfig *grokBillingConfig `json:"billingConfig"`
		Config        *grokBillingConfig `json:"config"`
	}
	if !fetchJSON(grokBillingURL, httpRequest{headers: headers}, &data) {
		return nil
	}
	cfg := &data.grokBillingConfig
	if data.BillingConfig != nil {
		cfg = data.BillingConfig
	} else if data.Config != nil {
		cfg = data.Config
	}
	var end any = cfg.BillingPeriodEnd
	if cfg.CurrentPeriod != nil && cfg.CurrentPeriod.End != nil {
		end = cfg.CurrentPeriod.End
	}
	var windows []Window
	if pct, ok := num(cfg.CreditUsagePercent); ok {
		windows = append(windows, pctWindow("Credit usage", pct, end).tagged(WindowKindMonthly, false))
	}
	if cfg.MonthlyLimit != nil && cfg.Used != nil {
		limit, okL := num(cfg.MonthlyLimit.Val)
		used, okU := num(cfg.Used.Val)
		if okL && okU && limit > 0 {
			windows = append(windows, pctWindow("Monthly budget", used/limit*100, end).tagged(WindowKindMonthly, false))
		}
	}
	return liveLimitsOf(windows, "")
}
