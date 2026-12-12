package claude

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPullRequestURLsReadsAndCachesPRLinks(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	cwd := filepath.Join(home, "repo")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatal(err)
	}
	projDir := filepath.Join(home, ".claude", "projects", encodeProjectPath(cwd))
	if err := os.MkdirAll(projDir, 0o755); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(projDir, "sess-1.jsonl")
	body := `{"type":"user","message":{"role":"user","content":"open a pr"}}` + "\n" +
		`{"type":"pr-link","prNumber":42,"prUrl":"https://github.com/org/repo/pull/42"}` + "\n" +
		`{"type":"pr-link","prNumber":42,"prUrl":"https://github.com/org/repo/pull/42"}` + "\n" +
		`{"type":"pr-link","prNumber":99,"prUrl":"https://github.com/org/repo/pull/99"}` + "\n"
	if err := os.WriteFile(file, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}

	got := chatProvider{}.PullRequestURLs(cwd, "sess-1")
	if len(got) != 2 || got[0] != "https://github.com/org/repo/pull/42" || got[1] != "https://github.com/org/repo/pull/99" {
		t.Fatalf("PullRequestURLs = %v, want [42, 99]", got)
	}

	if none := (chatProvider{}).PullRequestURLs(cwd, "missing"); len(none) != 0 {
		t.Fatalf("missing session got %v, want empty", none)
	}
}
