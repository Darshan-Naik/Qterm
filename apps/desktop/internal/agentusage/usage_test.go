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
	got := Collect([]AdapterRef{{ID: "codex", Name: "Codex"}})
	if len(got) != 1 || got[0].Totals.TotalTokens != 0 {
		t.Fatalf("%#v", got)
	}
}
