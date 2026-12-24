package agentusage

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"time"
)

const openCodeUsageURL = "https://opencode.ai/zen/go/v1/usage"

func openCodeLimits(ctx context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
	key := openCodeKey(m)
	if key == "" {
		return nil, nil
	}
	doc, err := m.ask(ctx, request{url: openCodeUsageURL, token: key})
	if err != nil {
		return nil, err
	}
	return namedWindows(doc, []namedWindow{
		{"5h limit", KindSession, []string{"rolling5h", "fiveHour", "five_hour", "session"}},
		{"Weekly limit", KindWeekly, []string{"weekly", "sevenDay", "seven_day"}},
		{"Monthly limit", KindMonthly, []string{"monthly", "thirtyDay", "thirty_day"}},
	}, "windows"), nil
}

func openCodeKey(m *Machine) string {
	auth := m.readJSON(".local", "share", "opencode", "auth.json")
	for _, name := range []string{"opencode-go", "opencodeGo", "opencode"} {
		if key := auth.text(name); key != "" {
			return key
		}
		if key := auth.object(name).text("key", "apiKey", "access", "token"); key != "" {
			return key
		}
	}
	return m.env("OPENCODE_API_KEY")
}

type namedWindow struct {
	label, kind string
	keys        []string
}

// namedWindows reads a report that gives each window under its own key, or
// else a list of them that say what they are called.
func namedWindows(doc fields, known []namedWindow, listKeys ...string) *Limits {
	var windows []Window
	read := func(label, kind string, w fields) {
		used, ok := w.usedPercent("usedPercent", "used_percent", "usagePercent", "utilization", "percent")
		if !ok {
			return
		}
		if own := w.text("label", "name"); own != "" {
			label = own
		}
		resets := w.reset("resetsAt", "resets_at", "resetAt", "reset_at")
		if left, ok := w.number("resetInSec", "reset_in_sec"); ok && left > 0 {
			resets = until(time.Duration(left) * time.Second)
		}
		windows = append(windows, Window{Label: label, UsedPercent: used, ResetsAt: resets, Kind: kind})
	}
	for _, k := range known {
		read(k.label, k.kind, doc.object(k.keys...))
	}
	if len(windows) == 0 {
		for _, w := range doc.list(listKeys...) {
			read("Limit", "", w)
		}
	}
	return limitsOf(windows, planNote(doc.text("plan")))
}

// scanOpenCode totals the replies it saves one per file.
func scanOpenCode(r *Report, m *Machine) {
	files := listFiles(m.path(".local", "share", "opencode", "storage", "message"), func(name string) bool {
		return strings.HasSuffix(name, ".json")
	})
	scanFiles(r, files, parseOpenCodeMessage)
}

func parseOpenCodeMessage(file string) ([]usageRec, bool) {
	b, err := os.ReadFile(file)
	if err != nil {
		return nil, false
	}
	var doc fields
	if json.Unmarshal(b, &doc) != nil {
		return nil, true
	}
	tokens := doc.object("tokens")
	rec := tokens.tokens()
	cached := fields{"cacheRead": tokens.object("cache")["read"], "cacheWrite": tokens.object("cache")["write"]}.tokens()
	rec.cacheReadTokens, rec.cacheCreationTokens = cached.cacheReadTokens, cached.cacheCreationTokens
	if rec.total() == 0 {
		return nil, true
	}
	if rec.model = doc.text("modelID", "model"); rec.model == "" {
		rec.model = "opencode"
	}
	rec.session = doc.text("sessionID", "sessionId")
	rec.tsMs = doc.object("time").at("completed", "created")
	return []usageRec{rec}, true
}
