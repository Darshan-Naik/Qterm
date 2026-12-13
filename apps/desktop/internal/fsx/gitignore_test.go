package fsx

import (
	"os"
	"path/filepath"
	"testing"
)

func TestGitignoreChainAndWorktreeExclude(t *testing.T) {
	root := t.TempDir()
	// Simulate repo .git/info/exclude + root & nested .gitignore.
	if err := os.MkdirAll(filepath.Join(root, ".git", "info"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, ".git", "info", "exclude"), []byte("/.worktree/\n*.tmp\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte("*.log\n!keep.log\nout/\ngenerated/**\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "sub", ".gitignore"), []byte("local.txt\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	frames := loadIgnoreChain(root, "sub")
	cases := []struct {
		rel   string
		isDir bool
		want  bool
	}{
		{".worktree", true, true},
		{"foo.tmp", false, true},
		{"debug.log", false, true},
		{"keep.log", false, false},
		{"out", true, true},
		{"out", false, false},
		{"generated/a/b.ts", false, true},
		{"sub/local.txt", false, true},
		{"local.txt", false, false},
		{"sub/main.go", false, false},
	}
	for _, tc := range cases {
		got := isIgnored(frames, tc.rel, tc.isDir)
		if got != tc.want {
			t.Errorf("isIgnored(%q, dir=%v) = %v, want %v", tc.rel, tc.isDir, got, tc.want)
		}
	}

	// Linked worktree: .git is a file pointing to gitdir with commondir -> main .git.
	wt := t.TempDir()
	wtGitDir := filepath.Join(root, ".git", "worktrees", "wt1")
	if err := os.MkdirAll(wtGitDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wtGitDir, "commondir"), []byte("../..\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wt, ".git"), []byte("gitdir: "+wtGitDir+"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	wtFrames := loadIgnoreChain(wt, "")
	if !isIgnored(wtFrames, ".worktree", true) {
		t.Fatalf("linked worktree should inherit .git/info/exclude")
	}
}
