package git

import (
	"os"
	"path/filepath"
	"strings"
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

func TestCopyPathKeepsLinksAndModes(t *testing.T) {
	src, dst := filepath.Join(t.TempDir(), "deps"), filepath.Join(t.TempDir(), "deps")
	if err := os.MkdirAll(filepath.Join(src, "pkg"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(src, "pkg", "run"), []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	// To a folder, and to nowhere: neither may stop the rest being copied.
	for name, target := range map[string]string{"a-dir": "pkg", "b-gone": "missing"} {
		if err := os.Symlink(target, filepath.Join(src, name)); err != nil {
			t.Fatal(err)
		}
	}
	for range 2 { // again over itself: what is there stays
		if err := copyPath(src, dst); err != nil {
			t.Fatal(err)
		}
	}
	if target, err := os.Readlink(filepath.Join(dst, "a-dir")); err != nil || target != "pkg" {
		t.Fatalf("link copied as %q, %v", target, err)
	}
	st, err := os.Stat(filepath.Join(dst, "a-dir", "run"))
	if err != nil || st.Mode().Perm() != 0o755 {
		t.Fatalf("got %v, %v", st, err)
	}
}

func TestAddWorktreeFromAWorktreeAndARemoteBranch(t *testing.T) {
	gitAvail(t)
	origin, dir := t.TempDir(), filepath.Join(t.TempDir(), "repo")
	gitCmd(t, origin, "init", "-b", "main")
	gitCmd(t, origin, "config", "user.email", "t@t")
	gitCmd(t, origin, "config", "user.name", "t")
	gitCmd(t, origin, "commit", "--allow-empty", "-m", "one")
	gitCmd(t, origin, "branch", "feat/other")
	gitCmd(t, origin, "clone", origin, dir)

	first := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "fix/a", Commitish: "origin/main"})
	if !first.OK {
		t.Fatalf("%+v", first)
	}
	if up, _, err := runRead(first.Path, timeoutQuick, "rev-parse", "--abbrev-ref", "@{upstream}"); err == nil {
		t.Fatalf("a new branch would push to %s", up)
	}
	same := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "feat/other", Commitish: "origin/feat/other"})
	if up, _, err := runRead(same.Path, timeoutQuick, "rev-parse", "--abbrev-ref", "@{upstream}"); err != nil || strings.TrimSpace(up) != "origin/feat/other" {
		t.Fatalf("the remote branch's own copy should follow it: %q %v", up, err)
	}

	nested := AddWorktreeOpts(first.Path, WorktreeAddOptions{NewBranch: "fix/b"})
	if !nested.OK || !samePath(filepath.Dir(nested.Path), filepath.Join(dir, WorktreeDir)) {
		t.Fatalf("made inside another worktree: %+v", nested)
	}

	// Another branch whose folder name comes out the same.
	if clash := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "fix-a"}); clash.OK || !strings.Contains(clash.Stderr, "fix/a") {
		t.Fatalf("%+v", clash)
	}

	if err := os.RemoveAll(nested.Path); err != nil {
		t.Fatal(err)
	}
	gone := false
	for _, w := range ListWorktrees(dir) {
		gone = gone || w.Branch == "fix/b" && w.Prunable
	}
	if !gone {
		t.Fatalf("a deleted folder isn't marked: %+v", ListWorktrees(dir))
	}
	if again := AddWorktreeOpts(dir, WorktreeAddOptions{Commitish: "fix/b"}); !again.OK || again.Branch != "fix/b" {
		t.Fatalf("couldn't put it back: %+v", again)
	}
}

func TestAddWorktreeOnABranchThatExists(t *testing.T) {
	dir := newRepo(t)
	gitCmd(t, dir, "commit", "--allow-empty", "-m", "first")
	gitCmd(t, dir, "branch", "feat/old")

	if r := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "feat/old"}); r.OK {
		t.Fatalf("made again: %+v", r)
	}
	old := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "feat/old", UseExisting: true})
	if !old.OK || old.Branch != "feat/old" || old.NewBranch {
		t.Fatalf("existing: %+v", old)
	}
	made := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "feat/new", UseExisting: true})
	if !made.OK || made.Branch != "feat/new" || !made.NewBranch {
		t.Fatalf("new: %+v", made)
	}
	// Its folder is taken by another branch's worktree: not that one instead.
	gitCmd(t, dir, "branch", "feat-new")
	if r := AddWorktreeOpts(dir, WorktreeAddOptions{NewBranch: "feat-new", UseExisting: true}); r.OK {
		t.Fatalf("wrong branch: %+v", r)
	}
}
