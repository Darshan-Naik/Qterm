package agentusage

import "context"

const cursorUsageURL = "https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage"

func cursorLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	token := m.Keychain(ctx, "cursor-access-token")
	if token == "" {
		token = m.readJSON(".cursor", "auth.json").text("accessToken", "access_token")
	}
	if token == "" {
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: cursorUsageURL, token: token, body: "{}", headers: map[string]string{
		"connect-protocol-version": "1", "x-cursor-client-type": "cli",
	}})
	if err != nil {
		return nil, err
	}
	plan := doc.object("planUsage")
	if plan["enabled"] == false {
		return nil, nil
	}
	resets := doc.reset("billingCycleEnd")
	var windows []Window
	if used, ok := plan.usedPercent("totalPercentUsed"); ok {
		windows = append(windows, Window{Label: "Overall", UsedPercent: used, ResetsAt: resets, Kind: KindMonthly})
	}
	for _, part := range []struct{ label, key string }{{"Auto / Cursor", "autoPercentUsed"}, {"API models", "apiPercentUsed"}} {
		if used, ok := plan.number(part.key); ok {
			windows = append(windows, Window{Label: part.label, UsedPercent: percent(used), ResetsAt: resets, Kind: KindMonthly, Scoped: true})
		}
	}
	return limitsOf(windows, ""), nil
}
