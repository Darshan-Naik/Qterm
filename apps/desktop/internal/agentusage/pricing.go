package agentusage

import "strings"

type modelPrice struct {
	input      float64 // USD per 1M tokens
	output     float64
	cacheRead  float64
	cacheWrite float64
}

// Public list prices (USD per 1M tokens) matched by longest prefix against
// the model ID. Unknown models return nil so estimates are never invented.
var modelPrices = map[string]modelPrice{
	// Anthropic Claude families
	"claude-opus":   {input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75},
	"claude-sonnet": {input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75},
	"claude-haiku":  {input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25},
	// OpenAI Codex / GPT-5 family
	"gpt-5": {input: 1.25, output: 10, cacheRead: 0.125, cacheWrite: 0},
	"codex": {input: 1.25, output: 10, cacheRead: 0.125, cacheWrite: 0},
	// Google Gemini families
	"gemini-2.5-pro":   {input: 1.25, output: 10, cacheRead: 0.31, cacheWrite: 0},
	"gemini-2.5-flash": {input: 0.15, output: 0.60, cacheRead: 0.0375, cacheWrite: 0},
	"gemini-3-pro":     {input: 1.25, output: 10, cacheRead: 0.31, cacheWrite: 0},
	"gemini-3-flash":   {input: 0.15, output: 0.60, cacheRead: 0.0375, cacheWrite: 0},
}

func priceForModel(model string) (modelPrice, bool) {
	norm := strings.ToLower(strings.TrimSpace(model))
	bestLen := 0
	var best modelPrice
	for prefix, price := range modelPrices {
		if strings.HasPrefix(norm, prefix) && len(prefix) > bestLen {
			bestLen = len(prefix)
			best = price
		}
	}
	return best, bestLen > 0
}

func estimateCostUSD(model string, in, out, cacheRead, cacheWrite int64) *float64 {
	p, ok := priceForModel(model)
	if !ok {
		return nil
	}
	usd := (float64(in)*p.input +
		float64(out)*p.output +
		float64(cacheRead)*p.cacheRead +
		float64(cacheWrite)*p.cacheWrite) / 1_000_000.0
	return &usd
}

func sumCostUSD(models []ModelStat) *float64 {
	var total float64
	any := false
	for _, m := range models {
		if m.CostUSD == nil {
			continue
		}
		total += *m.CostUSD
		any = true
	}
	if !any {
		return nil
	}
	return &total
}
