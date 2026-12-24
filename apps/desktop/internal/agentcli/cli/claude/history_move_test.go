package claude

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRelocateSessionMovesTranscriptAndSidecar(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("CLAUDE_CONFIG_DIR", "")
	from, to := filepath.Join(home, "gone"), t.TempDir()
	id := "11111111-2222-3333-4444-555555555555"
	dir := filepath.Join(projectsDir(), encodeProjectPath(from))
	if err := os.MkdirAll(filepath.Join(dir, id), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, id+".jsonl"), []byte("{}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := (adapter{}).RelocateSession(from, to, id); err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(projectsDir(), encodeProjectPath(resolvedPath(to)))
	for _, p := range []string{id + ".jsonl", id} {
		if _, err := os.Stat(filepath.Join(moved, p)); err != nil {
			t.Errorf("%s was left behind: %v", p, err)
		}
	}
	if transcriptPath(to, id) != filepath.Join(moved, id+".jsonl") {
		t.Fatal("the new folder doesn't find it")
	}
	if err := (adapter{}).RelocateSession(to, to, id); err != nil {
		t.Fatalf("already there: %v", err)
	}
	if err := (adapter{}).RelocateSession(from, to, "99999999-2222-3333-4444-555555555555"); err == nil {
		t.Fatal("nothing to move")
	}
}
