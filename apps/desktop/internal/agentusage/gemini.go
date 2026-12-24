package agentusage

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const geminiAPI = "https://cloudcode-pa.googleapis.com/v1internal:"

func geminiLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	creds := m.readJSON(".gemini", "oauth_creds.json")
	token := creds.text("access_token")
	if token == "" {
		return nil, nil
	}
	if expired(creds, "expiry_date") {
		// The CLI renews it the next time it runs.
		return nil, errBlocked
	}
	// The project and the plan's name; the quota can be asked without them.
	assist, _ := m.ask(ctx, request{url: geminiAPI + "loadCodeAssist", token: token, body: `{"metadata":{"ideType":"IDE_UNSPECIFIED"}}`})
	project := assist.text("cloudaicompanionProject")
	if project == "" {
		project = assist.object("cloudaicompanionProject").text("id")
	}
	body := "{}"
	if project != "" {
		body = fmt.Sprintf(`{"project":%q}`, project)
	}
	quota, err := m.ask(ctx, request{url: geminiAPI + "retrieveUserQuota", token: token, body: body})
	if err != nil {
		return nil, err
	}
	buckets := quota.list("buckets")
	pools := newPools()
	for _, b := range buckets {
		left, ok := b.number("remainingFraction")
		if !ok {
			continue
		}
		label := b.text("modelId")
		if label == "" {
			label = "Gemini"
		} else if len(buckets) > 4 {
			label = geminiFamily(label)
		}
		pools.add(Window{Label: label, UsedPercent: percent((1 - left) * 100), ResetsAt: b.reset("resetTime")})
	}
	return limitsOf(pools.windows, assist.object("currentTier").text("name")), nil
}

func geminiFamily(model string) string {
	switch lower := strings.ToLower(model); {
	case strings.Contains(lower, "flash"):
		return "Gemini Flash"
	case strings.Contains(lower, "pro"):
		return "Gemini Pro"
	}
	return model
}

// expired reports a login whose token ran out, or is about to.
func expired(creds fields, key string) bool {
	at := creds.at(key)
	return at > 0 && at < time.Now().Add(5*time.Second).UnixMilli()
}
