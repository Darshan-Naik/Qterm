package agentusage

import (
	"context"
	"time"
)

const grokBillingURL = "https://cli-chat-proxy.grok.com/v1/billing?format=credits"

func grokLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	token, user := grokLogin(m.readJSON(".grok", "auth.json"))
	if token == "" {
		return nil, nil
	}
	headers := map[string]string{"X-XAI-Token-Auth": "xai-grok-cli"}
	if user != "" {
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
	if resets.label == "" {
		resets = doc.reset("billingPeriodEnd")
	}
	var windows []Window
	if used, ok := doc.number("creditUsagePercent"); ok {
		windows = append(windows, Window{Label: "Credit usage", UsedPercent: percent(used), Kind: KindMonthly}.resets(resets))
	}
	limit, ok1 := doc.object("monthlyLimit").number("val")
	used, ok2 := doc.object("used").number("val")
	if ok1 && ok2 && limit > 0 {
		windows = append(windows, Window{Label: "Monthly budget", UsedPercent: percent(used / limit * 100), Kind: KindMonthly}.resets(resets))
	}
	return limitsOf(windows, ""), nil
}

// grokLogin reads the bearer token. Older files keep it at the top. The CLI
// now stores one object per account, with the token in key.
func grokLogin(auth fields) (token, user string) {
	if auth == nil {
		return "", ""
	}
	if token = auth.text("accessToken", "access_token", "token", "key"); token != "" {
		return token, auth.text("userId", "user_id")
	}
	var latest time.Time
	var found bool
	for _, v := range auth {
		raw, ok := v.(map[string]any)
		if !ok {
			continue
		}
		account := fields(raw)
		next := account.text("key", "accessToken", "access_token", "token")
		if next == "" {
			continue
		}
		when, _ := time.Parse(time.RFC3339Nano, account.text("expires_at"))
		if found && !when.After(latest) {
			continue
		}
		token, user, latest, found = next, account.text("userId", "user_id"), when, true
	}
	return token, user
}
