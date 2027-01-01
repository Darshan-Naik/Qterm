package agentusage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type roundTrip func(*http.Request) (int, string)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) {
	code, body := f(r)
	if code == 0 {
		return nil, errors.New("offline")
	}
	return &http.Response{StatusCode: code, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
}

// testMachine is a computer with these files in the user's home, whose
// network answers with reply.
func testMachine(t *testing.T, files map[string]string, reply roundTrip) *Machine {
	t.Helper()
	home := t.TempDir()
	for name, body := range files {
		path := filepath.Join(home, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	env := map[string]string{"DEEPSEEK_API_KEY": "tok", "MINIMAX_API_KEY": "tok", "ZAI_API_KEY": "tok"}
	return &Machine{
		Home:     home,
		Getenv:   func(k string) string { return env[k] },
		Keychain: func(context.Context, string) string { return "" },
		Run:      func(context.Context, string, ...string) ([]byte, error) { return nil, errors.New("no such command") },
		HTTP:     &http.Client{Transport: reply},
		turns:    &turns{slot: make(chan struct{}, 1)},
	}
}

// show writes windows as "label used kind[*]", * for scoped ones.
func show(l *Limits) string {
	if l == nil {
		return "none"
	}
	var out []string
	for _, w := range l.Windows {
		s := fmt.Sprintf("%s %.0f %s", w.Label, w.UsedPercent, w.Kind)
		if w.Scoped {
			s += "*"
		}
		if w.Detail != "" {
			s += " (" + w.Detail + ")"
		}
		out = append(out, s)
	}
	return strings.Join(out, "; ")
}

func TestLimitReaders(t *testing.T) {
	cases := []struct {
		id    string
		files map[string]string
		host  string
		reply string
		want  string
	}{
		{
			id: "claude", files: map[string]string{".claude/.credentials.json": `{"claudeAiOauth":{"accessToken":"tok","subscriptionType":"max"}}`},
			host: "api.anthropic.com",
			reply: `{"five_hour":{"utilization":12.4,"resets_at":"2030-01-01T00:00:00Z"},"seven_day":{"utilization":80},"seven_day_opus":{"utilization":null},
				"seven_day_sonnet":{"utilization":5},"extra_usage":{"is_enabled":true,"utilization":20,"used_credits":1000,"monthly_limit":5000,"currency":"USD"}}`,
			want: "Current session 12 session; Current week (all models) 80 weekly; Current week (Sonnet) 5 weekly*; Extra usage 20 extra ($10.00 of $50.00 this month)",
		},
		{
			id: "codex", files: map[string]string{".codex/auth.json": `{"tokens":{"access_token":"tok","account_id":"acc"}}`},
			host: "chatgpt.com",
			reply: `{"plan_type":"plus","rate_limit":{"primary_window":{"used_percent":30,"limit_window_seconds":18000,"reset_at":1900000000},"secondary_window":{"used_percent":7,"limit_window_seconds":604800}},
				"spend_control":{"individual_limit":{"remaining_percent":0}},"credits":{"has_credits":true,"balance":"12.7"}}`,
			want: "5h limit 30 session; Weekly limit 7 weekly; Monthly credit limit 100 extra (13 credits remaining)",
		},
		{
			id: "cursor", files: map[string]string{".cursor/auth.json": `{"accessToken":"tok"}`}, host: "api2.cursor.sh",
			reply: `{"billingCycleEnd":"1900000000000","planUsage":{"used":50,"limit":200,"autoPercentUsed":3,"apiPercentUsed":"60"}}`,
			want:  "Overall 25 monthly; Auto / Cursor 3 monthly*; API models 60 monthly*",
		},
		{
			id: "gemini", files: map[string]string{".gemini/oauth_creds.json": `{"access_token":"tok","expiry_date":4102444800000}`}, host: "cloudcode-pa.googleapis.com",
			reply: `{"cloudaicompanionProject":{"id":"p"},"buckets":[{"modelId":"gemini-3-pro","remainingFraction":0.25},{"modelId":"gemini-3-pro","remainingFraction":0.5},{"modelId":"x"}]}`,
			want:  "gemini-3-pro 75 ",
		},
		{
			id: "grok", files: map[string]string{".grok/auth.json": `{"access_token":"tok"}`}, host: "cli-chat-proxy.grok.com",
			reply: `{"config":{"creditUsagePercent":40,"monthlyLimit":{"val":10},"used":{"val":1}}}`,
			want:  "Credit usage 40 monthly; Monthly budget 10 monthly",
		},
		{
			id: "grok", files: map[string]string{".grok/auth.json": `{
				"https://auth.x.ai::old":{"key":"stale","user_id":"old","expires_at":"2020-01-01T00:00:00Z"},
				"https://auth.x.ai::acc":{"key":"tok","user_id":"user-1","expires_at":"2030-01-01T00:00:00Z"}}`},
			host:  "cli-chat-proxy.grok.com",
			reply: `{"config":{"creditUsagePercent":40,"monthlyLimit":{"val":10},"used":{"val":1}}}`,
			want:  "Credit usage 40 monthly; Monthly budget 10 monthly",
		},
		{
			id: "kimi", files: map[string]string{
				".kimi-code/config.toml": `token_name = "b"`, ".kimi-code/credentials/a.json": `{"access_token":"other"}`, ".kimi-code/credentials/b.json": `{"access_token":"tok"}`,
			}, host: "api.kimi.com",
			reply: `{"limits":[{"window":{"duration":300,"timeUnit":"TIME_UNIT_MINUTE"},"detail":{"limit":"100","remaining":"40"}},{"detail":{"limit":10,"used":1}}],
				"usage":{"limit":200,"used":20},"usages":{"limit_month_total":{"used_ratio":0.5}}}`,
			want: "5h limit 60 session; Session limit 10 session; Weekly limit 10 weekly; Monthly limit 50 monthly",
		},
		{
			id: "opencode", files: map[string]string{".local/share/opencode/auth.json": `{"opencode-go":{"type":"api","key":"tok"}}`}, host: "opencode.ai",
			reply: `{"rolling5h":{"usagePercent":1,"resetInSec":60},"weekly":{"used":1,"limit":4}}`,
			want:  "5h limit 1 session; Weekly limit 25 weekly",
		},
		{
			id: "dsh", host: "api.deepseek.com",
			reply: `{"is_available":true,"balance_infos":[{"currency":"USD","total_balance":"4.50"}]}`,
			want:  "Account balance 0  ($4.50 available)",
		},
		{
			id: "minimax-code", host: "platform.minimax.io",
			reply: `{"base_resp":{"status_code":0},"model_remains":[{"model_name":"other"},{"model_name":"general","current_interval_remaining_percent":90,"remains_time":60000,"current_weekly_used_percent":10,"current_weekly_total_percent":50}]}`,
			want:  "5h limit 10 session; Weekly limit 20 weekly",
		},
		{
			id: "zcode", host: "api.z.ai",
			reply: `{"data":{"limits":[{"type":"TOKENS_LIMIT","unit":3,"number":5,"percentage":11},{"type":"TOKENS_LIMIT","unit":6,"number":1,"percentage":2},{"type":"TIME_LIMIT","currentValue":5,"total":10}]}}`,
			want:  "5h token limit 11 session; 1w token limit 2 weekly; Monthly MCP limit 50 monthly*",
		},
	}
	for _, c := range cases {
		t.Run(c.id, func(t *testing.T) {
			m := testMachine(t, c.files, func(r *http.Request) (int, string) {
				if r.URL.Host != c.host || r.URL.Scheme != "https" {
					t.Errorf("asked %s", r.URL)
				}
				if r.Header.Get("Authorization") != "Bearer tok" {
					t.Error("wrong login sent")
				}
				return 200, c.reply
			})
			src, _ := sourceFor(sources, c.id)
			got, err := src.Limits(context.Background(), m, AdapterRef{ID: c.id})
			if err != nil || show(got) != c.want {
				t.Fatalf("%v\n got %s\nwant %s", err, show(got), c.want)
			}
			// Signed out, there is nothing to ask with and nothing to show.
			bare := testMachine(t, nil, func(r *http.Request) (int, string) { t.Errorf("asked %s signed out", r.URL.Host); return 500, "" })
			bare.Getenv = nil
			if got, err := src.Limits(context.Background(), bare, AdapterRef{ID: c.id}); got != nil || err != nil {
				t.Fatalf("signed out: %v %v", show(got), err)
			}
		})
	}
}

func TestCLIReaders(t *testing.T) {
	reports := map[string]string{
		"/bin/agy":  `Loading {"command":{"data":{"groups":[{"buckets":[{"name":"Gemini 3 Pro (high)","remaining_fraction":0.4},{"name":"Gemini 3 Pro (low)","remaining_fraction":0.1}]}]}}}`,
		"/bin/muse": `{"plan":"pro","session":{"used_percent":10},"weekly":{"used":1,"limit":2}}`,
		"gh":        `{"login":"Ann","copilot_plan":"pro","quota_snapshots":{"premium_interactions":{"entitlement":300,"remaining":150},"chat":{"unlimited":true},"completions":{"entitlement":0}}}`,
	}
	cases := []struct{ id, path, want string }{
		{"agy", "/bin/agy", "Gemini 3 Pro 90 "},
		{"muse", "/bin/muse", "Session limit 10 session; Weekly limit 50 weekly"},
		{"copilot", "", "Premium requests 50 monthly; Chat 0 monthly*"},
	}
	m := testMachine(t, map[string]string{".copilot/config.json": `{"lastLoggedInUser":{"login":"ann","host":"https://github.com"}}`}, nil)
	m.Run = func(_ context.Context, bin string, _ ...string) ([]byte, error) { return []byte(reports[bin]), nil }
	for _, c := range cases {
		src, _ := sourceFor(sources, c.id)
		got, err := src.Limits(context.Background(), m, AdapterRef{ID: c.id, Path: c.path})
		if err != nil || show(got) != c.want {
			t.Errorf("%s: %v %s", c.id, err, show(got))
		}
	}
	// Another account's numbers are never shown as this one's.
	reports["gh"] = strings.Replace(reports["gh"], "Ann", "bo", 1)
	src, _ := sourceFor(sources, "copilot")
	if got, _ := src.Limits(context.Background(), m, AdapterRef{ID: "copilot"}); got != nil {
		t.Fatalf("%s", show(got))
	}
}

// script writes a stand-in CLI.
func script(t *testing.T, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "cli")
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+body), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

// Where the endpoint can't be asked, the CLI is.
func TestTheCLIAnswersForItsAccount(t *testing.T) {
	const codexServer = `read init; echo '{"id":1,"result":{}}'; read ready; read ask
case "$ask" in *account/rateLimits/read*) ;; *) exit 1;; esac
echo '{"method":"configWarning","params":{}}'
`
	const claudeCLI = `case "$*" in *stream-json*) ;; *) exit 1;; esac
read init; echo '{"type":"control_response","response":{"subtype":"success","request_id":"init","response":{}}}'
read ask; case "$ask" in *get_usage*) ;; *) exit 1;; esac
`
	claudeSays := func(response string) string {
		return claudeCLI + `echo '{"type":"control_response","response":{"request_id":"usage",` + response + `}}'` + "\nread never\n"
	}
	expired := map[string]string{
		".codex/auth.json":          `{"tokens":{"access_token":"tok"}}`,
		".claude/.credentials.json": `{"claudeAiOauth":{"accessToken":"tok"}}`,
	}
	cases := []struct {
		name, id string
		files    map[string]string
		script   string
		want     string
	}{
		{"codex with an expired login", "codex", expired, codexServer + `echo '{"id":2,"result":{"rateLimits":{"planType":"pro",
"primary":{"usedPercent":30,"windowDurationMins":300,"resetsAt":1900000000},"secondary":{"usedPercent":7,"windowDurationMins":10080},
"individualLimit":{"limit":"2000","used":"1539.87","remainingPercent":23},"credits":{"hasCredits":true,"unlimited":false,"balance":"5"}}}}' | tr -d '\n'; echo; read never`,
			"5h limit 30 session; Weekly limit 7 weekly; Monthly credit limit 77 extra (1,540 of 2,000 credits used)"},
		{"codex signed out", "codex", nil, codexServer + `echo '{"id":2,"error":{"code":-32600,"message":"authentication required"}}'; read never`, "none"},
		{"codex with an API key", "codex", map[string]string{".codex/auth.json": `{"OPENAI_API_KEY":"k"}`}, "exit 1", "none"},
		{"claude with an expired login", "claude", expired, claudeSays(`"subtype":"success","response":{"subscription_type":"max","rate_limits_available":true,"rate_limits":{"five_hour":{"utilization":12},"model_scoped":[{"display_name":"Opus","utilization":4}]}}`),
			"Current session 12 session; Current week (Opus) 4 weekly*"},
		{"claude signed out", "claude", nil, claudeSays(`"subtype":"success","response":{"rate_limits_available":false,"rate_limits":null}`), "none"},
		{"claude too old to say", "claude", nil, claudeSays(`"subtype":"error","error":"unknown request"`), "Current session 18 session"},
	}
	for _, c := range cases {
		m := testMachine(t, c.files, func(*http.Request) (int, string) { return 401, "" })
		m.Run = func(context.Context, string, ...string) ([]byte, error) {
			return []byte("Current session: 18% used"), nil
		}
		src, _ := sourceFor(sources, c.id)
		got, err := src.Limits(context.Background(), m, AdapterRef{ID: c.id, Path: script(t, c.script)})
		if err != nil || show(got) != c.want {
			t.Errorf("%s: %v %s", c.name, err, show(got))
		}
	}
	m := testMachine(t, nil, nil)
	src, _ := sourceFor(sources, "codex")
	for _, broken := range []string{"exit 1", codexServer + `echo '{"id":2,"error":{"code":-32603,"message":"503"}}'; read never`} {
		if _, err := src.Limits(context.Background(), m, AdapterRef{ID: "codex", Path: script(t, broken)}); err == nil {
			t.Errorf("%q said nothing about the plan", broken)
		}
	}
}

// Where a login can be, and the shapes it is kept in.
func TestLoginsAreFound(t *testing.T) {
	elsewhere := t.TempDir()
	if err := os.WriteFile(filepath.Join(elsewhere, "auth.json"), []byte(`{"tokens":{"access_token":"tok"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(elsewhere, ".credentials.json"), []byte(`{"accessToken":"tok"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	reply := func(r *http.Request) (int, string) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			return 401, ""
		}
		return 200, `{"five_hour":{"utilization":1},"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000}}}`
	}
	for _, id := range []string{"claude", "codex"} {
		m := testMachine(t, nil, reply)
		m.Getenv = func(k string) string {
			return map[string]string{"CODEX_HOME": elsewhere, "CLAUDE_CONFIG_DIR": elsewhere}[k]
		}
		src, _ := sourceFor(sources, id)
		if got, err := src.Limits(context.Background(), m, AdapterRef{ID: id}); err != nil || got == nil {
			t.Errorf("%s in a folder of its own: %v", id, err)
		}
	}
	m := testMachine(t, nil, reply)
	m.Keychain = func(context.Context, string) string { return "tok" }
	if got, err := claudeLimits(context.Background(), m, AdapterRef{}); err != nil || got == nil {
		t.Errorf("a bare token in the keychain: %v", err)
	}
}

func TestTurnedAwayTokensWait(t *testing.T) {
	asked := 0
	m := testMachine(t, nil, func(*http.Request) (int, string) { asked++; return 401, `{"error":"secret-token"}` })
	for range 3 {
		_, err := m.ask(context.Background(), request{url: "https://x.dev", token: "secret-token"})
		if err == nil || strings.Contains(err.Error(), "secret-token") {
			t.Fatalf("err = %v", err)
		}
	}
	if asked != 1 {
		t.Fatalf("asked %d times", asked)
	}
	// Signing in again is a new token, tried at once.
	_, _ = m.ask(context.Background(), request{url: "https://x.dev", token: "new"})
	if asked != 2 {
		t.Fatalf("asked %d times", asked)
	}
	if got := retryAfter("90"); got != 90*time.Second {
		t.Fatalf("retry after %v", got)
	}
}

func TestReplyFiles(t *testing.T) {
	m := testMachine(t, map[string]string{
		".pi/agent/sessions/a/1.jsonl": `{"type":"message","message":{"role":"assistant","model":"m","timestamp":1750000000000,"usage":{"input":10,"output":5,"cacheRead":2,"cost":{"total":0.5}}}}` + "\n" +
			`{"type":"message","message":{"role":"assistant","model":"m","timestamp":1750000000000,"usage":{"input":1,"output":1,"cost":{"total":0.25}}}}`,
		".local/share/opencode/storage/message/s1/a.json": `{"sessionID":"s1","modelID":"claude-sonnet-4-6","time":{"created":1750000000000},"tokens":{"input":100,"output":10,"cache":{"read":5,"write":1}}}`,
		".local/share/opencode/storage/message/s1/b.json": `{"sessionID":"s1","modelID":"claude-sonnet-4-6","tokens":{"input":1}}`,
		".local/share/opencode/storage/message/s1/c.json": `{"sessionID":"s1","role":"user"}`,
		".muse/sessions/x/session.jsonl":                  `{"timestamp":"2026-06-10T10:00:00Z","model":"muse-1","usage":{"prompt_tokens":7,"completion_tokens":3}}`,
	}, nil)
	cases := []struct {
		id       string
		total    int64
		sessions int
		cost     bool
	}{{"pi", 19, 1, true}, {"opencode", 117, 1, true}, {"muse", 10, 1, false}}
	for _, c := range cases {
		src, _ := sourceFor(sources, c.id)
		var r Report
		src.Scan(&r, m)
		finalizeReport(&r)
		if r.Totals.TotalTokens != c.total || r.Totals.Sessions != c.sessions || (r.Totals.CostUSD != nil) != c.cost {
			t.Errorf("%s: %+v", c.id, r.Totals)
		}
		if c.id == "pi" && *r.Totals.CostUSD != 0.75 {
			t.Errorf("pi cost %v", *r.Totals.CostUSD)
		}
	}
}
