package git

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func newRepo(t *testing.T) string {
	t.Helper()
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	gitCmd(t, dir, "config", "user.email", "t@t")
	gitCmd(t, dir, "config", "user.name", "t")
	return dir
}

func writeFile(t *testing.T, dir, name, body string) {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func commitAll(t *testing.T, dir, msg string) {
	t.Helper()
	gitCmd(t, dir, "add", "-A")
	gitCmd(t, dir, "commit", "-m", msg)
}

func gitOut(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		t.Fatalf("git %v: %v", args, err)
	}
	return strings.TrimSpace(string(out))
}

func TestCommitDetail(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "a\n")
	commitAll(t, dir, "first")
	writeFile(t, dir, "a.txt", "a2\n")
	writeFile(t, dir, "dir/b.txt", "b\n")
	gitCmd(t, dir, "add", "-A")
	gitCmd(t, dir, "commit", "-m", "second", "-m", "the body")
	gitCmd(t, dir, "mv", "a.txt", "c.txt")
	gitCmd(t, dir, "commit", "-m", "rename")

	head := gitOut(t, dir, "rev-parse", "HEAD~1")
	d := GetCommitDetail(dir, head)
	if !d.OK || d.Body != "the body" || len(d.Files) != 2 {
		t.Fatalf("detail: %+v", d)
	}
	r := GetCommitDetail(dir, gitOut(t, dir, "rev-parse", "HEAD"))
	if len(r.Files) != 1 || r.Files[0].Status != "R" || r.Files[0].OldPath != "a.txt" || r.Files[0].Path != "c.txt" {
		t.Fatalf("rename: %+v", r.Files)
	}
	if bad := GetCommitDetail(dir, "--all"); bad.OK {
		t.Fatal("accepted a flag as a hash")
	}
}

func TestRevertCherryPickAndCheckoutCommit(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "1\n")
	commitAll(t, dir, "one")
	writeFile(t, dir, "a.txt", "2\n")
	commitAll(t, dir, "two")
	two := gitOut(t, dir, "rev-parse", "HEAD")

	if r := RevertCommit(dir, two); !r.OK {
		t.Fatalf("revert: %+v", r)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "a.txt")); string(b) != "1\n" {
		t.Fatalf("after revert: %q", b)
	}

	gitCmd(t, dir, "checkout", "-b", "side", "HEAD~2")
	if r := CherryPickCommit(dir, two); !r.OK {
		t.Fatalf("cherry-pick: %+v", r)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "a.txt")); string(b) != "2\n" {
		t.Fatalf("after cherry-pick: %q", b)
	}

	if r := CheckoutCommit(dir, two); !r.OK {
		t.Fatalf("detach: %+v", r)
	}
	if got := gitOut(t, dir, "rev-parse", "--abbrev-ref", "HEAD"); got != "HEAD" {
		t.Fatalf("expected detached, got %q", got)
	}
}

func TestBranchAndTagAt(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "1\n")
	commitAll(t, dir, "one")
	one := gitOut(t, dir, "rev-parse", "HEAD")
	writeFile(t, dir, "a.txt", "2\n")
	commitAll(t, dir, "two")

	if r := CreateBranchAt(dir, "from one", one); !r.OK {
		t.Fatalf("branch: %+v", r)
	}
	if got := gitOut(t, dir, "rev-parse", "from-one"); got != one {
		t.Fatalf("branch at %q", got)
	}
	if got := gitOut(t, dir, "rev-parse", "--abbrev-ref", "HEAD"); got != "main" {
		t.Fatalf("switched to %q", got)
	}
	if r := CreateBranchAt(dir, "from-one", one); r.OK || !strings.Contains(r.Stderr, "already exists") {
		t.Fatalf("duplicate: %+v", r)
	}
	if r := CreateTag(dir, "v1", one, ""); !r.OK {
		t.Fatalf("tag: %+v", r)
	}
	if r := CreateTag(dir, "v1.1", one, "notes"); !r.OK {
		t.Fatalf("annotated tag: %+v", r)
	}
	if got := gitOut(t, dir, "cat-file", "-t", "v1.1"); got != "tag" {
		t.Fatalf("v1.1 is %q", got)
	}
	if r := CreateTag(dir, "-bad", one, ""); r.OK {
		t.Fatal("accepted a flag as a tag")
	}
}

func TestUndoLastCommit(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "1\n")
	commitAll(t, dir, "one")
	if r := UndoLastCommit(dir); r.OK {
		t.Fatal("undid the root commit")
	}
	writeFile(t, dir, "a.txt", "2\n")
	commitAll(t, dir, "two")

	g := GetGraph(dir, 10)
	if !g.HeadUnpushed || g.Head == "" {
		t.Fatalf("graph head: %+v", g)
	}
	if r := UndoLastCommit(dir); !r.OK {
		t.Fatalf("undo: %+v", r)
	}
	snap := LoadSnapshot(dir)
	if len(snap.Files) != 1 || !snap.Files[0].Staged {
		t.Fatalf("changes not kept staged: %+v", snap.Files)
	}

	// Once a remote has the commit it is no longer undoable.
	commitAll(t, dir, "two again")
	gitCmd(t, dir, "update-ref", "refs/remotes/origin/main", "HEAD")
	if g := GetGraph(dir, 10); g.HeadUnpushed {
		t.Fatal("pushed head reported unpushed")
	}
	if r := UndoLastCommit(dir); r.OK {
		t.Fatal("undid a pushed commit")
	}
}

func TestGraphPaging(t *testing.T) {
	dir := newRepo(t)
	for i := 0; i < 5; i++ {
		writeFile(t, dir, "a.txt", strings.Repeat("x", i+1))
		commitAll(t, dir, "c")
	}
	g := GetGraph(dir, 3)
	if len(g.Commits) != 3 || !g.HasMore {
		t.Fatalf("page 1: %d more=%v", len(g.Commits), g.HasMore)
	}
	g = GetGraph(dir, 6)
	if len(g.Commits) != 5 || g.HasMore {
		t.Fatalf("page 2: %d more=%v", len(g.Commits), g.HasMore)
	}
}

func TestCheckoutRemoteBranch(t *testing.T) {
	origin := newRepo(t)
	writeFile(t, origin, "a.txt", "1\n")
	commitAll(t, origin, "one")
	gitCmd(t, origin, "branch", "feature")

	dir := t.TempDir()
	gitCmd(t, dir, "clone", "-q", origin, ".")
	if r := CheckoutRemoteBranch(dir, "origin/feature"); !r.OK {
		t.Fatalf("checkout remote: %+v", r)
	}
	if got := gitOut(t, dir, "rev-parse", "--abbrev-ref", "HEAD"); got != "feature" {
		t.Fatalf("on %q", got)
	}
	if got := gitOut(t, dir, "rev-parse", "--abbrev-ref", "feature@{upstream}"); got != "origin/feature" {
		t.Fatalf("upstream %q", got)
	}
	gitCmd(t, dir, "checkout", "-q", "main")
	// The local branch exists now: switch to it rather than fail.
	if r := CheckoutRemoteBranch(dir, "origin/feature"); !r.OK {
		t.Fatalf("second checkout: %+v", r)
	}
	if r := CheckoutRemoteBranch(dir, "origin/missing"); r.OK {
		t.Fatal("checked out a missing branch")
	}
	if r := CheckoutRemoteBranch(dir, "feature"); r.OK {
		t.Fatal("accepted a local name")
	}
}

func TestPathOps(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "src/a.txt", "a\n")
	writeFile(t, dir, "src/b.txt", "b\n")
	commitAll(t, dir, "one")
	writeFile(t, dir, "src/a.txt", "a2\n")
	writeFile(t, dir, "src/b.txt", "b2\n")
	writeFile(t, dir, "src/new.txt", "n\n")

	files := []string{"src/a.txt", "src/b.txt", "src/new.txt"}
	if r := StagePaths(dir, files); !r.OK {
		t.Fatalf("stage: %+v", r)
	}
	for _, f := range LoadSnapshot(dir).Files {
		if !f.Staged || f.Unstaged {
			t.Fatalf("not staged: %+v", f)
		}
	}
	if r := UnstagePaths(dir, []string{"src/a.txt", "src/new.txt"}); !r.OK {
		t.Fatalf("unstage: %+v", r)
	}
	// From the Changes list: a.txt goes back, the untracked file is removed,
	// staged b.txt is untouched.
	if r := DiscardPaths(dir, []string{"src/a.txt", "src/new.txt"}, false); !r.OK {
		t.Fatalf("discard: %+v", r)
	}
	snap := LoadSnapshot(dir)
	if len(snap.Files) != 1 || snap.Files[0].Path != "src/b.txt" || !snap.Files[0].Staged {
		t.Fatalf("after discard: %+v", snap.Files)
	}
	// From the Staged list: back to HEAD.
	if r := DiscardPaths(dir, []string{"src/b.txt"}, true); !r.OK {
		t.Fatalf("discard staged: %+v", r)
	}
	if snap := LoadSnapshot(dir); len(snap.Files) != 0 {
		t.Fatalf("still dirty: %+v", snap.Files)
	}
}

func TestStashesAreNamedByNumberWhateverTheDateFormat(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "1\n")
	commitAll(t, dir, "one")
	gitCmd(t, dir, "config", "log.date", "iso")
	writeFile(t, dir, "a.txt", "2\n")
	if r := Stash(dir, "half done"); !r.OK {
		t.Fatalf("stash: %+v", r)
	}
	list := ListStashes(dir)
	if len(list) != 1 || list[0].Ref != "stash@{0}" {
		t.Fatalf("got %+v", list)
	}
	if r := StashApply(dir, list[0].Ref); !r.OK || readFile(t, dir, "a.txt") != "2\n" {
		t.Fatalf("apply: %+v", r)
	}
}
