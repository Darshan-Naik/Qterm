package claude

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestReadMCPLog(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", "")
	a := adapter{}
	if got := a.ReadMCPLog("/w/app", "claude.ai Linear"); len(got) != 0 {
		t.Fatalf("nothing logged, got %v", got)
	}
	dir := a.MCPLogDir("/w/app", "claude.ai Linear")
	if filepath.Base(dir) != "mcp-logs-claude-ai-Linear" || filepath.Base(filepath.Dir(dir)) != "-w-app" {
		t.Fatalf("dir = %s", dir)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for i := 1; i <= 4; i++ {
		write(fmt.Sprintf("2026-01-0%d.jsonl", i), fmt.Sprintf(`{"debug":"run %d","timestamp":"2026-01-0%dT10:00:00.000Z"}`+"\n", i, i))
	}
	write("2026-01-05.jsonl", `{"error":"spawn ENOENT","timestamp":"2026-01-05T10:00:00.000Z"}`+"\n"+
		`{"debug":{"code":1}}`+"\n"+`{"other":true}`+"\n"+`{"debug":"cut o`)
	got := a.ReadMCPLog("/w/app", "claude.ai Linear")
	want := []string{"run 3", "run 4", "spawn ENOENT", `{"code":1}`}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i, text := range want {
		if got[i].Text != text || got[i].Error != (text == "spawn ENOENT") {
			t.Errorf("line %d: %+v", i, got[i])
		}
	}
	if got[2].At == 0 || got[3].At != 0 {
		t.Errorf("times: %+v", got)
	}
}
