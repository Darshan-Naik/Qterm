package agentusage

import "context"

const grokBillingURL = "https://cli-chat-proxy.grok.com/v1/billing?format=credits"

func grokLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	auth := m.readJSON(".grok", "auth.json")
	token := auth.text("accessToken", "access_token", "token")
	if token == "" {
		return nil, nil
	}
	headers := map[string]string{"X-XAI-Token-Auth": "xai-grok-cli"}
	if user := auth.text("userId", "user_id"); user != "" {
		headers["x-userid"] = user
	}
	doc, err := m.ask(ctx, request{url: grokBillingURL, token: token, headers: headers})
	if err != nil {
		return nil, err
	}
	if cfg := doc.object("billingConfig", "config"); cfg != nil {
		doc = cfg
	}
	resets := doc.object("currentPeriod").reset("end")
	if resets == "" {
		resets = doc.reset("billingPeriodEnd")
	}
	var windows []Window
	if used, ok := doc.number("creditUsagePercent"); ok {
		windows = append(windows, Window{Label: "Credit usage", UsedPercent: percent(used), ResetsAt: resets, Kind: KindMonthly})
	}
	limit, ok1 := doc.object("monthlyLimit").number("val")
	used, ok2 := doc.object("used").number("val")
	if ok1 && ok2 && limit > 0 {
		windows = append(windows, Window{Label: "Monthly budget", UsedPercent: percent(used / limit * 100), ResetsAt: resets, Kind: KindMonthly})
	}
	return limitsOf(windows, ""), nil
}
