package agentusage

import (
	"encoding/json"
	"math"
	"strconv"
	"strings"
	"time"
)

// What a window measures: a plan window by its length, or spend beyond the
// plan, which only matters once the plan's own windows are used up. Empty
// when the provider doesn't say (per-model pools, balances).
const (
	KindSession = "session"
	KindDaily   = "daily"
	KindWeekly  = "weekly"
	KindMonthly = "monthly"
	KindExtra   = "extra"
)

const (
	dayMinutes   = 24 * 60
	weekMinutes  = 7 * dayMinutes
	monthMinutes = 28 * dayMinutes
)

// kindForMinutes is a plan window's kind from its length.
func kindForMinutes(minutes float64) string {
	switch {
	case minutes <= 0:
		return ""
	case minutes < dayMinutes:
		return KindSession
	case minutes < weekMinutes:
		return KindDaily
	case minutes < monthMinutes:
		return KindWeekly
	default:
		return KindMonthly
	}
}

// fields is a decoded JSON object read by any of the names a value goes by:
// these reports aren't documented, and their spelling differs by version.
type fields map[string]any

func (f fields) object(keys ...string) fields {
	for _, k := range keys {
		if m, ok := f[k].(map[string]any); ok {
			return m
		}
	}
	return nil
}

func (f fields) list(keys ...string) []fields {
	for _, k := range keys {
		raw, ok := f[k].([]any)
		if !ok {
			continue
		}
		out := make([]fields, 0, len(raw))
		for _, v := range raw {
			if m, ok := v.(map[string]any); ok {
				out = append(out, m)
			}
		}
		return out
	}
	return nil
}

func (f fields) text(keys ...string) string {
	for _, k := range keys {
		if s, ok := f[k].(string); ok && strings.TrimSpace(s) != "" {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

// number takes numbers and numeric strings, with or without a percent sign.
func (f fields) number(keys ...string) (float64, bool) {
	for _, k := range keys {
		if n, ok := toNumber(f[k]); ok {
			return n, true
		}
	}
	return 0, false
}

func toNumber(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, !math.IsNaN(n) && !math.IsInf(n, 0)
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	case string:
		f, err := strconv.ParseFloat(strings.TrimSuffix(strings.TrimSpace(n), "%"), 64)
		return f, err == nil && !math.IsNaN(f) && !math.IsInf(f, 0)
	}
	return 0, false
}

func (f fields) reset(keys ...string) resetTime {
	for _, k := range keys {
		if r := readReset(f[k], 0); r.label != "" {
			return r
		}
	}
	return resetTime{}
}

func percent(v float64) float64 { return clampPct(math.Round(v)) }

// usedPercent reads how full a window is: said outright under one of the
// keys, or worked out from used and limit.
func (f fields) usedPercent(keys ...string) (float64, bool) {
	if n, ok := f.number(keys...); ok {
		return percent(n), true
	}
	used, ok1 := f.number("used")
	limit, ok2 := f.number("limit", "total")
	if ok1 && ok2 && limit > 0 {
		return percent(used / limit * 100), true
	}
	return 0, false
}

// sourceLive marks limits the provider just gave, as opposed to a copy an
// agent left on disk.
const sourceLive = "live"

func limitsOf(windows []Window, note string) *Limits {
	if len(windows) == 0 {
		return nil
	}
	return &Limits{Windows: windows, Source: sourceLive, Note: note}
}

func planNote(plan string) string {
	if plan == "" {
		return ""
	}
	return strings.ToUpper(plan[:1]) + plan[1:] + " plan"
}

// until is when something remaining runs out, for reports that say how long
// is left.
func until(left time.Duration) resetTime {
	return readReset(float64(time.Now().Add(left).UnixMilli()), 0)
}
