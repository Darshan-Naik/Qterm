package agentusage

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const kimiUsagesURL = "https://api.kimi.com/coding/v1/usages"

var kimiTokenNameRE = regexp.MustCompile(`(?:token_name|oauth_key)\s*=\s*["']([^"']+)["']`)

func kimiHomes() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	return []string{filepath.Join(home, ".kimi-code"), filepath.Join(home, ".kimi")}
}

func readKimiToken() string {
	for _, home := range kimiHomes() {
		credsDir := filepath.Join(home, "credentials")
		entries, err := os.ReadDir(credsDir)
		if err != nil {
			continue
		}
		var candidates []string
		if raw, err := os.ReadFile(filepath.Join(home, "config.toml")); err == nil {
			if m := kimiTokenNameRE.FindStringSubmatch(string(raw)); m != nil && strings.TrimSpace(m[1]) != "" {
				candidates = append(candidates, filepath.Join(credsDir, strings.TrimSpace(m[1])+".json"))
			}
		}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				continue
			}
			full := filepath.Join(credsDir, e.Name())
			if len(candidates) == 0 || candidates[0] != full {
				candidates = append(candidates, full)
			}
		}
		for _, file := range candidates {
			var creds struct {
				AccessToken any `json:"access_token"`
				ExpiresAt   any `json:"expires_at"`
			}
			if !readJSONFile(file, &creds) {
				continue
			}
			token := str(creds.AccessToken)
			if token == "" {
				continue
			}
			if exp, ok := num(creds.ExpiresAt); ok && exp > 0 {
				expMs := exp
				if exp < 1e12 {
					expMs = exp * 1000
				}
				if expMs < float64(time.Now().UnixMilli()+5_000) {
					continue
				}
			}
			return token
		}
	}
	return ""
}

type kimiDetail struct {
	Limit     any `json:"limit"`
	Remaining any `json:"remaining"`
	Used      any `json:"used"`
	ResetTime any `json:"resetTime"`
	ResetAt   any `json:"resetAt"`
}

func kimiWindowLabel(duration float64, hasDuration bool, unit string) string {
	if !hasDuration || duration <= 0 {
		return "Session limit"
	}
	d := int(duration)
	unit = strings.ToUpper(unit)
	switch {
	case strings.Contains(unit, "HOUR"):
		return fmt.Sprintf("%dh limit", d)
	case strings.Contains(unit, "DAY"):
		if d == 7 {
			return "Weekly limit"
		}
		return fmt.Sprintf("%d-day limit", d)
	case strings.Contains(unit, "MINUTE"):
		if d%60 == 0 {
			return fmt.Sprintf("%dh limit", d/60)
		}
		return fmt.Sprintf("%dm limit", d)
	}
	return "Session limit"
}

// kimiWindowMinutes is the window's length in minutes, for its kind.
func kimiWindowMinutes(duration float64, hasDuration bool, unit string) float64 {
	if !hasDuration || duration <= 0 {
		return 0
	}
	unit = strings.ToUpper(unit)
	switch {
	case strings.Contains(unit, "HOUR"):
		return duration * 60
	case strings.Contains(unit, "DAY"):
		return duration * dayMinutes
	case strings.Contains(unit, "MINUTE"):
		return duration
	}
	return 0
}

func kimiDetailWindow(label string, d *kimiDetail, kind WindowKind) *Window {
	if d == nil {
		return nil
	}
	limit, okL := num(d.Limit)
	used, okU := num(d.Used)
	if !okU && okL {
		if rem, ok := num(d.Remaining); ok {
			used, okU = limit-rem, true
		}
	}
	if !okL || limit <= 0 || !okU {
		return nil
	}
	w := pctWindow(label, used/limit*100, firstPresent(d.ResetTime, d.ResetAt)).tagged(kind, false)
	return &w
}

func fetchKimiLimits() *Limits {
	token := readKimiToken()
	if token == "" {
		return nil
	}
	var data struct {
		Usage  *kimiDetail `json:"usage"`
		Limits []struct {
			Window *struct {
				Duration any `json:"duration"`
				TimeUnit any `json:"timeUnit"`
			} `json:"window"`
			Detail *kimiDetail `json:"detail"`
		} `json:"limits"`
		Usages *struct {
			MonthTotal *struct {
				UsedRatio any `json:"used_ratio"`
				ResetTime any `json:"reset_time"`
			} `json:"limit_month_total"`
		} `json:"usages"`
	}
	if !fetchJSON(kimiUsagesURL, httpRequest{headers: map[string]string{
		"Authorization": "Bearer " + token,
		"Accept":        "application/json",
	}}, &data) {
		return nil
	}
	var windows []Window
	for _, entry := range data.Limits {
		var dur float64
		var hasDur bool
		unit := ""
		if entry.Window != nil {
			dur, hasDur = num(entry.Window.Duration)
			unit = str(entry.Window.TimeUnit)
		}
		// An unsized window is the rolling session one (see kimiWindowLabel).
		kind := windowKindForMinutes(kimiWindowMinutes(dur, hasDur, unit))
		if kind == "" {
			kind = WindowKindSession
		}
		if w := kimiDetailWindow(kimiWindowLabel(dur, hasDur, unit), entry.Detail, kind); w != nil {
			windows = append(windows, *w)
		}
	}
	if w := kimiDetailWindow("Weekly limit", data.Usage, WindowKindWeekly); w != nil {
		windows = append(windows, *w)
	}
	if data.Usages != nil && data.Usages.MonthTotal != nil {
		if ratio, ok := num(data.Usages.MonthTotal.UsedRatio); ok {
			windows = append(windows, pctWindow("Monthly limit", ratio*100, data.Usages.MonthTotal.ResetTime).tagged(WindowKindMonthly, false))
		}
	}
	return liveLimitsOf(windows, "")
}
