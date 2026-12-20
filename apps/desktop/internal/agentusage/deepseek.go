package agentusage

import (
	"fmt"
	"strings"
)

const deepSeekBalanceURL = "https://api.deepseek.com/user/balance"

func formatBalance(amount float64, currency string) string {
	code := strings.ToUpper(currency)
	if code == "USD" {
		return fmt.Sprintf("$%.2f available", amount)
	}
	return fmt.Sprintf("%.2f %s available", amount, code)
}

func fetchDeepSeekLimits() *Limits {
	key := userEnv("DEEPSEEK_API_KEY")
	if key == "" {
		return nil
	}
	var data struct {
		IsAvailable  any `json:"is_available"`
		BalanceInfos []struct {
			Currency     any `json:"currency"`
			TotalBalance any `json:"total_balance"`
		} `json:"balance_infos"`
	}
	if !fetchJSON(deepSeekBalanceURL, httpRequest{headers: map[string]string{
		"Authorization": "Bearer " + key,
		"Accept":        "application/json",
	}}, &data) || len(data.BalanceInfos) == 0 {
		return nil
	}
	var windows []Window
	for _, row := range data.BalanceInfos {
		amount, ok := num(row.TotalBalance)
		if !ok {
			continue
		}
		currency := str(row.Currency)
		if currency == "" {
			currency = "USD"
		}
		label := "Account balance"
		if len(data.BalanceInfos) > 1 {
			label = "Balance (" + strings.ToUpper(currency) + ")"
		}
		used := 0.0
		if data.IsAvailable == false || amount <= 0 {
			used = 100
		}
		windows = append(windows, Window{Label: label, UsedPercent: used, Detail: formatBalance(amount, currency)})
	}
	return liveLimitsOf(windows, "")
}
