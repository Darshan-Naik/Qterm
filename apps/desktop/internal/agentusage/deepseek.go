package agentusage

import (
	"context"
	"strings"
)

const deepSeekBalanceURL = "https://api.deepseek.com/user/balance"

func deepSeekLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	key := m.env("DEEPSEEK_API_KEY")
	if key == "" {
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: deepSeekBalanceURL, token: key})
	if err != nil {
		return nil, err
	}
	var windows []Window
	rows := doc.list("balance_infos")
	for _, row := range rows {
		left, ok := row.number("total_balance")
		if !ok {
			continue
		}
		currency := row.text("currency")
		w := Window{Label: "Account balance", Detail: money(left, currency) + " available"}
		if len(rows) > 1 {
			w.Label = "Balance (" + strings.ToUpper(currency) + ")"
		}
		if doc["is_available"] == false || left <= 0 {
			w.UsedPercent = 100
		}
		windows = append(windows, w)
	}
	return limitsOf(windows, ""), nil
}
