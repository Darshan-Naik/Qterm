package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestRenameSessionIsWhatTheHistoryShows(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("CLAUDE_CONFIG_DIR", "")
	cwd, id := filepath.Join(home, "p"), "11111111-2222-3333-4444-555555555555"
	a := adapter{}
	if a.RenameSession(cwd, id, "Login fix") == nil {
		t.Fatal("named a conversation that isn't written down yet")
	}
	path := filepath.Join(projectsDir(), encodeProjectPath(cwd), id+".jsonl")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	body := `{"type":"user","cwd":"` + cwd + `","message":{"content":"please look at the login"}}` + "\n" +
		`{"type":"ai-title","aiTitle":"Investigate login"}` + "\n"
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	listed := func() string {
		list, err := a.ListSessions(core.SessionQuery{Limit: 10})
		if err != nil || len(list) != 1 {
			t.Fatalf("%v %v", list, err)
		}
		return list[0].Title
	}
	if got := listed(); got != "Investigate login" {
		t.Errorf("before: %q", got)
	}
	for range 2 {
		if err := a.RenameSession(cwd, id, `Login "fix"`); err != nil {
			t.Fatal(err)
		}
	}
	if got := listed(); got != `Login "fix"` {
		t.Errorf("after: %q", got)
	}
	if s, _ := a.TranscriptSession(path); s.Title != `Login "fix"` {
		t.Errorf("one by one: %q", s.Title)
	}
	b, _ := os.ReadFile(path)
	if !strings.HasPrefix(string(b), body) || strings.Count(string(b), "custom-title") != 1 {
		t.Errorf("the record: %s", b)
	}
}
