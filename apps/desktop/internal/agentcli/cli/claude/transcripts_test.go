package claude

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTranscriptFilesAndSession(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, ".claude", "projects", "-nowhere")
	_ = os.MkdirAll(filepath.Join(dir, "abc", "subagents"), 0o755)
	p := filepath.Join(dir, "abc.jsonl")
	_ = os.WriteFile(p, []byte(`{"type":"user","message":{"content":"fix the flaky test"}}`+"\n"), 0o644)
	files := (adapter{}).TranscriptFiles()
	if len(files) != 1 || files[0] != p {
		t.Fatalf("files = %v", files)
	}
	s, ok := (adapter{}).TranscriptSession(p)
	if !ok || s.ID != "abc" || s.Title != "fix the flaky test" || s.CLI != "claude" {
		t.Fatalf("session = %+v", s)
	}
}
