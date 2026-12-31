package git

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConflictCode(t *testing.T) {
	cases := []struct {
		code string
		want bool
	}{
		{"UU", true},
		{"AA", true},
		{"DD", true},
		{"AU", true},
		{"UA", true},
		{"M ", false},
		{" M", false},
		{"??", false},
	}
	for _, c := range cases {
		if got := isConflictCode(c.code); got != c.want {
			t.Errorf("isConflictCode(%q)=%v want %v", c.code, got, c.want)
		}
	}
}

func TestParseConflictFileLine(t *testing.T) {
	f, ok := parseFileRecord("UU conflicted.go")
	if !ok || !f.Conflicted || f.Staged {
		t.Fatalf("got %+v", f)
	}
}

func TestSuggestCommitMessage(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	gitCmd(t, dir, "config", "user.email", "t@t")
	gitCmd(t, dir, "config", "user.name", "t")
	if err := os.WriteFile(filepath.Join(dir, "hello.go"), []byte("package hello\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := Stage(dir, "hello.go"); !r.OK {
		t.Fatalf("stage: %+v", r)
	}
	sug := SuggestCommitMessage(dir)
	if !sug.OK || !strings.Contains(sug.Message, "hello.go") {
		t.Fatalf("suggestion: %+v", sug)
	}
}

func TestGetGraphAndBlame(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	gitCmd(t, dir, "config", "user.email", "t@t")
	gitCmd(t, dir, "config", "user.name", "t")
	path := filepath.Join(dir, "a.txt")
	if err := os.WriteFile(path, []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, dir, "add", "a.txt")
	gitCmd(t, dir, "commit", "-m", "first")
	if err := os.WriteFile(path, []byte("one\ntwo\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, dir, "add", "a.txt")
	gitCmd(t, dir, "commit", "-m", "second")

	g := GetGraph(dir, 10)
	if len(g.Commits) < 2 {
		t.Fatalf("graph %+v", g)
	}
	blame := GetBlame(dir, "a.txt")
	if blame == nil || len(blame.Lines) != 2 {
		t.Fatalf("blame %+v", blame)
	}
	hist := GetFileHistory(dir, "a.txt", 5)
	if len(hist) < 2 {
		t.Fatalf("history %+v", hist)
	}
}
