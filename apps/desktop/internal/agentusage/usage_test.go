package agentusage

import (
	"os"
	"path/filepath"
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

func TestParseWindowLine(t *testing.T) {
	limits := &Limits{}
	text := "Current session: 18% used · resets Jun 27 at 7:39am (Asia/Calcutta)\n"
	for _, raw := range []string{text} {
		m := windowRE.FindStringSubmatch(ansiRE.ReplaceAllString(raw, ""))
		if m == nil {
			t.Fatal("no match")
		}
		limits.Windows = append(limits.Windows, Window{Label: m[1], UsedPercent: 18})
	}
	if len(limits.Windows) != 1 || limits.Windows[0].Label != "Current session" {
		t.Fatalf("%#v", limits)
	}
}

func TestCollectEmpty(t *testing.T) {
	got := Collect([]AdapterRef{{ID: "demo", Name: "Demo"}, {ID: "plain", Name: "Plain Terminal"}})
	if len(got) != 1 || got[0].AdapterID != "demo" || got[0].Totals.TotalTokens != 0 {
		t.Fatalf("%#v", got)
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
	if r.Totals.CostUSD == nil || *r.Totals.CostUSD <= 0 {
		t.Fatalf("expected non-zero codex cost estimate, got %#v", r.Totals.CostUSD)
	}
	if r.Limits == nil || len(r.Limits.Windows) != 2 || r.Limits.Windows[0].Label != "5h limit" || r.Limits.Windows[1].Label != "Weekly limit" {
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

type fakeUsageProvider struct{}

func (fakeUsageProvider) IDs() []string { return []string{"custom-test-provider"} }

func (fakeUsageProvider) Fill(r *Report, _ AdapterRef) {
	acc := newReportAccumulator()
	acc.add("custom-model", 100, 50, 0, 0, 150, 1750000000000)
	acc.addSession()
	acc.flush(r)
}

func TestProviderRegistryPluggable(t *testing.T) {
	Register(fakeUsageProvider{})
	if _, ok := Lookup("custom-test-provider"); !ok {
		t.Fatal("expected custom-test-provider to be registered")
	}
	got := Collect([]AdapterRef{{ID: "custom-test-provider", Name: "Custom"}})
	if len(got) != 1 || got[0].Totals.TotalTokens != 150 || got[0].Totals.Sessions != 1 {
		t.Fatalf("unexpected custom provider report: %#v", got)
	}
}
