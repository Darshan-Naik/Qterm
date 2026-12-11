package git

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParsePathList(t *testing.T) {
	raw := `
# comment
.env
node_modules
../escape
/abs
*.log
.git/config
foo/bar
`
	got := parsePathList(raw)
	if len(got) != 3 || got[0] != ".env" || got[1] != "node_modules" || got[2] != "foo/bar" {
		t.Fatalf("got %+v", got)
	}
}

func TestBranchToDirName(t *testing.T) {
	if BranchToDirName("feat/foo") != "feat-foo" {
		t.Fatal(BranchToDirName("feat/foo"))
	}
	if BranchToDirName("@@@") != "worktree" {
		t.Fatal(BranchToDirName("@@@"))
	}
}

func TestCopyWorktreeIncludes(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	gitCmd(t, dir, "config", "user.email", "t@t")
	gitCmd(t, dir, "config", "user.name", "t")
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("hi"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, dir, "add", "a.txt")
	gitCmd(t, dir, "commit", "-m", "first")
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("SECRET=1"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".gitignore"), []byte(".env\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, dir, "add", ".gitignore")
	gitCmd(t, dir, "commit", "-m", "ignore")
	if err := os.WriteFile(filepath.Join(dir, WorktreeIncludeFile), []byte(".env\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	added := AddWorktree(dir, "with-env")
	if !added.OK {
		t.Fatalf("add %+v", added)
	}
	if len(added.Copied) != 1 || added.Copied[0] != ".env" {
		t.Fatalf("copied %+v", added.Copied)
	}
	data, err := os.ReadFile(filepath.Join(added.Path, ".env"))
	if err != nil || string(data) != "SECRET=1" {
		t.Fatalf("env %v %q", err, data)
	}
}
