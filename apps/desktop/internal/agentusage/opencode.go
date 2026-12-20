package agentusage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/filecache"
)

const openCodeGoUsageURL = "https://opencode.ai/zen/go/v1/usage"

func init() {
	Register(openCodeProvider{})
}

type openCodeProvider struct{}

func (openCodeProvider) IDs() []string { return []string{"opencode", "opencode2"} }

func openCodeDataDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".local", "share", "opencode")
}

// OpenCodeAuthPath is where OpenCode keeps its provider logins.
func OpenCodeAuthPath() string {
	dir := openCodeDataDir()
	if dir == "" {
		return ""
	}
	return filepath.Join(dir, "auth.json")
}

func (openCodeProvider) Fill(r *Report, ref AdapterRef) {
	dir := openCodeDataDir()
	if dir == "" {
		return
	}
	var limits *Limits
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		limits = openCodeProvider{}.Limits(ref)
	}()
	scanOpenCodeMessages(r, filepath.Join(dir, "storage", "message"))
	wg.Wait()
	r.Limits = limits
}

func (openCodeProvider) Limits(ref AdapterRef) *Limits {
	return liveLimits.get("opencode", ref.Fresh, fetchOpenCodeLimits)
}

func openCodeKey(entry any) string {
	if s := str(entry); s != "" {
		return s
	}
	if m := asMap(entry); m != nil {
		return firstStr(m["key"], m["apiKey"], m["access"], m["token"])
	}
	return ""
}

func readOpenCodeAPIKey() string {
	var auth map[string]any
	if readJSONFile(OpenCodeAuthPath(), &auth) {
		for _, k := range []string{"opencode-go", "opencodeGo", "opencode"} {
			if key := openCodeKey(auth[k]); key != "" {
				return key
			}
		}
	}
	return userEnv("OPENCODE_API_KEY")
}

func openCodeWindow(fallback string, w map[string]any) *Window {
	if w == nil {
		return nil
	}
	pct, ok := firstNum(w["usagePercent"], w["usedPercent"], w["used_percent"], w["percent"])
	if !ok {
		used, okU := num(w["used"])
		limit, okL := num(w["limit"])
		if okU && okL && limit > 0 {
			pct, ok = used/limit*100, true
		}
	}
	if !ok {
		return nil
	}
	var reset any = firstPresent(w["resetAt"], w["resetsAt"], w["resets_at"])
	if secs, ok := firstNum(w["resetInSec"], w["reset_in_sec"]); ok && secs > 0 {
		reset = float64(time.Now().UnixMilli()) + secs*1000
	}
	label := firstStr(w["label"], w["name"])
	if label == "" {
		label = fallback
	}
	out := pctWindow(label, pct, reset)
	return &out
}

func fetchOpenCodeLimits() *Limits {
	key := readOpenCodeAPIKey()
	if key == "" {
		return nil
	}
	var data map[string]any
	if !fetchJSON(openCodeGoUsageURL, httpRequest{headers: map[string]string{
		"Authorization": "Bearer " + key,
		"Accept":        "application/json",
	}}, &data) {
		return nil
	}
	pick := func(keys ...string) map[string]any {
		for _, k := range keys {
			if m := asMap(data[k]); m != nil {
				return m
			}
		}
		return nil
	}
	var windows []Window
	if w := openCodeWindow("5h limit", pick("rolling5h", "fiveHour", "five_hour", "session")); w != nil {
		windows = append(windows, w.tagged(WindowKindSession, false))
	}
	if w := openCodeWindow("Weekly limit", pick("weekly", "sevenDay", "seven_day")); w != nil {
		windows = append(windows, w.tagged(WindowKindWeekly, false))
	}
	if w := openCodeWindow("Monthly limit", pick("monthly", "thirtyDay", "thirty_day")); w != nil {
		windows = append(windows, w.tagged(WindowKindMonthly, false))
	}
	if len(windows) == 0 {
		list, _ := data["windows"].([]any)
		for _, item := range list {
			if w := openCodeWindow("Limit", asMap(item)); w != nil {
				windows = append(windows, *w)
			}
		}
	}
	return liveLimitsOf(windows, "")
}

type openCodeMessage struct {
	rec       tokenRec
	sessionID string
}

var openCodeMessageCache = filecache.New[openCodeMessage](20_000)

func parseOpenCodeMessage(file string) (openCodeMessage, bool) {
	data, err := os.ReadFile(file)
	if err != nil {
		return openCodeMessage{}, false
	}
	var parsed map[string]any
	if json.Unmarshal(data, &parsed) != nil {
		return openCodeMessage{}, true
	}
	tokens := asMap(parsed["tokens"])
	if tokens == nil {
		return openCodeMessage{}, true
	}
	cache := asMap(tokens["cache"])
	rec := tokenRec{
		inputTokens:         tokenCount(tokens["input"]),
		outputTokens:        tokenCount(tokens["output"]),
		cacheReadTokens:     tokenCount(cache["read"]),
		cacheCreationTokens: tokenCount(cache["write"]),
	}
	if rec.total() == 0 {
		return openCodeMessage{}, true
	}
	rec.model = modelOr(firstPresent(parsed["modelID"], parsed["model"]), "opencode")
	t := asMap(parsed["time"])
	rec.atMs = tsMillis(firstPresent(t["completed"], t["created"]))
	return openCodeMessage{rec: rec, sessionID: firstStr(parsed["sessionID"], parsed["sessionId"])}, true
}

func scanOpenCodeMessages(r *Report, root string) {
	acc := newReportAccumulator()
	sessions := map[string]struct{}{}
	for _, file := range listFiles(root, func(n string) bool { return strings.HasSuffix(n, ".json") }) {
		msg, mtime, ok := openCodeMessageCache.Get(file, func() (openCodeMessage, bool) { return parseOpenCodeMessage(file) })
		if !ok || msg.rec.total() == 0 {
			continue
		}
		at := msg.rec.atMs
		if at == 0 {
			at = mtime
		}
		acc.add(msg.rec.model, msg.rec.inputTokens, msg.rec.outputTokens, msg.rec.cacheReadTokens, msg.rec.cacheCreationTokens, msg.rec.total(), at)
		if msg.sessionID != "" {
			sessions[msg.sessionID] = struct{}{}
		}
	}
	for range sessions {
		acc.addSession()
	}
	acc.flush(r)
}
