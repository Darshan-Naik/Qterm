package agentusage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	geminiLoadCodeAssistURL = "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist"
	geminiRetrieveQuotaURL  = "https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota"
)

// GeminiCredentialsPath is where the Gemini CLI keeps its OAuth login.
func GeminiCredentialsPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".gemini", "oauth_creds.json")
}

func readGeminiToken() string {
	var creds struct {
		AccessToken any `json:"access_token"`
		ExpiryDate  any `json:"expiry_date"`
	}
	if !readJSONFile(GeminiCredentialsPath(), &creds) {
		return ""
	}
	token := str(creds.AccessToken)
	if token == "" {
		return ""
	}
	if exp, ok := num(creds.ExpiryDate); ok && exp > 0 && exp < float64(time.Now().UnixMilli()+5_000) {
		return ""
	}
	return token
}

func geminiModelLabel(modelID string) string {
	lower := strings.ToLower(modelID)
	switch {
	case strings.Contains(lower, "flash"):
		return "Gemini Flash"
	case strings.Contains(lower, "pro"):
		return "Gemini Pro"
	}
	return modelID
}

func fetchGeminiLimits() *Limits {
	token := readGeminiToken()
	if token == "" {
		return nil
	}
	headers := map[string]string{
		"Authorization": "Bearer " + token,
		"Content-Type":  "application/json",
	}
	var assist struct {
		Project     any `json:"cloudaicompanionProject"`
		CurrentTier *struct {
			Name string `json:"name"`
		} `json:"currentTier"`
	}
	_ = fetchJSON(geminiLoadCodeAssistURL, httpRequest{
		method:  "POST",
		headers: headers,
		body:    `{"metadata":{"ideType":"IDE_UNSPECIFIED"}}`,
	}, &assist)
	project := str(assist.Project)
	if obj, ok := assist.Project.(map[string]any); ok {
		project = str(obj["id"])
	}
	body := "{}"
	if project != "" {
		b, _ := json.Marshal(map[string]string{"project": project})
		body = string(b)
	}
	var quota struct {
		Buckets []struct {
			ModelID           any `json:"modelId"`
			RemainingFraction any `json:"remainingFraction"`
			ResetTime         any `json:"resetTime"`
		} `json:"buckets"`
	}
	if !fetchJSON(geminiRetrieveQuotaURL, httpRequest{method: "POST", headers: headers, body: body}, &quota) || len(quota.Buckets) == 0 {
		return nil
	}
	order := []string{}
	byLabel := map[string]Window{}
	for _, b := range quota.Buckets {
		remaining, ok := num(b.RemainingFraction)
		if !ok {
			continue
		}
		modelID := str(b.ModelID)
		if modelID == "" {
			modelID = "Gemini"
		}
		label := modelID
		if len(quota.Buckets) > 4 {
			label = geminiModelLabel(modelID)
		}
		w := pctWindow(label, (1-remaining)*100, b.ResetTime)
		prev, exists := byLabel[label]
		if !exists {
			order = append(order, label)
			byLabel[label] = w
		} else if w.UsedPercent > prev.UsedPercent || (w.UsedPercent == prev.UsedPercent && prev.ResetsAt == "" && w.ResetsAt != "") {
			byLabel[label] = w
		}
	}
	windows := make([]Window, 0, len(order))
	for _, l := range order {
		windows = append(windows, byLabel[l])
	}
	note := ""
	if assist.CurrentTier != nil {
		note = strings.TrimSpace(assist.CurrentTier.Name)
	}
	return liveLimitsOf(windows, note)
}
