package agentusage

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestScanTranscripts(t *testing.T) {
	dir := t.TempDir()
	proj := filepath.Join(dir, "proj")
	if err := os.MkdirAll(proj, 0o755); err != nil {
		t.Fatal(err)
	}
	body := `{"type":"assistant","timestamp":"2024-06-01T12:00:00.000Z","message":{"id":"m1","model":"demo","usage":{"input_tokens":10,"output_tokens":5,"cache_read_input_tokens":0,"cache_creation_input_tokens":0}}}
{"type":"user"}
`
	if err := os.WriteFile(filepath.Join(proj, "s1.jsonl"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	var r Report
	scanTranscripts(&r, dir)
	if r.Totals.TotalTokens != 15 {
		t.Fatalf("tokens got %d", r.Totals.TotalTokens)
	}
	if len(r.ByModel) != 1 || r.ByModel[0].Model != "demo" {
		t.Fatalf("models %#v", r.ByModel)
	}
	if len(r.Daily) != 1 {
		t.Fatalf("daily %#v", r.Daily)
	}
}

func TestParseClaudeReport(t *testing.T) {
	got := parseClaudeReport("You are using your subscription\n\n\x1b[1mCurrent session\x1b[0m: 18% used · resets Jun 27 at 7:39am (Asia/Calcutta)\n" +
		"Current week (all models): 53% used\nCurrent week (Opus): 9% used\nExtra usage: 1% used\n")
	want := []Window{
		{Label: "Current session", UsedPercent: 18, ResetsAt: "Jun 27 at 7:39am", Kind: KindSession},
		{Label: "Current week (all models)", UsedPercent: 53, Kind: KindWeekly},
		{Label: "Current week (Opus)", UsedPercent: 9, Kind: KindWeekly, Scoped: true},
		{Label: "Extra usage", UsedPercent: 1, Kind: KindExtra},
	}
	if got == nil || !reflect.DeepEqual(got.Windows, want) || got.Note != "You are using your subscription" {
		t.Fatalf("%+v", got)
	}
}

func TestScanCodexSessions(t *testing.T) {
	dir := t.TempDir()
	body := `{"type":"session_meta","timestamp":"2026-06-10T10:00:00Z","payload":{"timestamp":"2026-06-10T10:00:00Z"}}
{"type":"turn_context","payload":{"model":"gpt-5.3-codex"}}
{"type":"event_msg","timestamp":"2026-06-10T10:01:00Z","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":1000,"cached_input_tokens":200,"output_tokens":300,"total_tokens":1300}},"rate_limits":{"primary":{"used_percent":42,"window_minutes":300}}}}
{"type":"event_msg","timestamp":"2026-06-10T10:05:00Z","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":2000,"cached_input_tokens":500,"output_tokens":600,"total_tokens":2600}},"rate_limits":{"primary":{"used_percent":55,"window_minutes":300},"secondary":{"used_percent":20,"window_minutes":10080}}}}
`
	if err := os.WriteFile(filepath.Join(dir, "rollout-1.jsonl"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	var r Report
	scanCodexSessions(&r, dir)
	finalizeReport(&r)
	if r.Totals.TotalTokens != 2600 || r.Totals.Sessions != 1 {
		t.Fatalf("unexpected codex totals: %#v", r.Totals)
	}
	// The cached part of the input is counted, and priced, once.
	if r.Totals.InputTokens != 1500 || r.Totals.CacheReadTokens != 500 {
		t.Fatalf("unexpected codex split: %#v", r.Totals)
	}
	if r.Totals.CostUSD == nil || *r.Totals.CostUSD <= 0 {
		t.Fatalf("expected non-zero codex cost estimate, got %#v", r.Totals.CostUSD)
	}
	if r.Limits == nil || len(r.Limits.Windows) != 2 || r.Limits.Windows[0].Label != "5h limit" || r.Limits.Windows[1].Label != "Weekly limit" ||
		r.Limits.Windows[0].Kind != KindSession || r.Limits.Windows[1].Kind != KindWeekly {
		t.Fatalf("unexpected codex limits: %#v", r.Limits)
	}
}

func TestScanAntigravityBrain(t *testing.T) {
	dir := t.TempDir()
	logsDir := filepath.Join(dir, "conv-1", ".system_generated", "logs")
	if err := os.MkdirAll(logsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	body := `{"type":"PLANNER_RESPONSE","model":"claude-sonnet-4-6","created_at":"2026-06-11T12:00:00Z","input_tokens":10000,"output_tokens":2000,"cache_read_tokens":50000,"cache_creation_tokens":1000}
{"type":"USER_INPUT","text":"hello"}
`
	if err := os.WriteFile(filepath.Join(logsDir, "transcript.jsonl"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	var r Report
	scanAntigravityBrain(&r, dir)
	finalizeReport(&r)
	if r.Totals.TotalTokens != 63000 || r.Totals.Sessions != 1 {
		t.Fatalf("unexpected agy totals: %#v", r.Totals)
	}
	if r.Totals.CostUSD == nil || *r.Totals.CostUSD <= 0 {
		t.Fatalf("expected non-zero agy cost estimate, got %#v", r.Totals.CostUSD)
	}
}

func TestKindForMinutes(t *testing.T) {
	for minutes, want := range map[float64]string{0: "", -5: "", 300: KindSession, 1440: KindDaily, 10080: KindWeekly, 43200: KindMonthly} {
		if got := kindForMinutes(minutes); got != want {
			t.Errorf("%v minutes = %q, want %q", minutes, got, want)
		}
	}
}

func TestClaudeKind(t *testing.T) {
	cases := []struct {
		label, kind string
		scoped      bool
	}{
		{"Current session", KindSession, false},
		{"Current week (all models)", KindWeekly, false},
		{"Current week (Opus)", KindWeekly, true},
		{"Current week", KindWeekly, false},
		{"Extra usage", KindExtra, false},
		{"Something else", "", false},
	}
	for _, c := range cases {
		if kind, scoped := claudeKind(c.label); kind != c.kind || scoped != c.scoped {
			t.Errorf("%q = %q, %v", c.label, kind, scoped)
		}
	}
}

func TestZCodeWindow(t *testing.T) {
	cases := []struct {
		row         fields
		label, kind string
		scoped      bool
	}{
		{fields{"type": "TOKENS_LIMIT", "unit": 3.0, "number": 5.0}, "5h token limit", KindSession, false},
		{fields{"type": "tokens_limit", "unit": 6.0}, "Token limit", KindWeekly, false},
		{fields{"type": "TOKENS_LIMIT", "unit": 9.0}, "Token limit", "", false},
		{fields{"type": "TIME_LIMIT"}, "Monthly MCP limit", KindMonthly, true},
		{fields{"type": "DAILY_CAP"}, "daily cap", "", false},
		{fields{}, "Quota limit", "", false},
	}
	for _, c := range cases {
		if label, kind, scoped := zcodeWindow(c.row); label != c.label || kind != c.kind || scoped != c.scoped {
			t.Errorf("%v = %q %q %v", c.row, label, kind, scoped)
		}
	}
}

func TestGrouped(t *testing.T) {
	for n, want := range map[float64]string{0: "0", 999: "999", 1000: "1,000", 1234567.4: "1,234,567", -1000: "-1,000", -100: "-100"} {
		if got := grouped(n); got != want {
			t.Errorf("%v = %q", n, got)
		}
	}
}
