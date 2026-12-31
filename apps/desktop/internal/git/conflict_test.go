package git

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// conflictRepo is on main, about to take in branch "other": both changed
// text.txt, main deleted gone.txt which other changed, and other deleted
// left.txt which main changed.
func conflictRepo(t *testing.T) string {
	t.Helper()
	dir := newRepo(t)
	for _, name := range []string{"text.txt", "gone.txt", "left.txt"} {
		writeFile(t, dir, name, "base\n")
	}
	commitAll(t, dir, "base")
	gitCmd(t, dir, "checkout", "-b", "other")
	writeFile(t, dir, "text.txt", "theirs\n")
	writeFile(t, dir, "gone.txt", "theirs\n")
	gitCmd(t, dir, "rm", "-q", "left.txt")
	commitAll(t, dir, "theirs")
	gitCmd(t, dir, "checkout", "main")
	writeFile(t, dir, "text.txt", "ours\n")
	writeFile(t, dir, "left.txt", "ours\n")
	gitCmd(t, dir, "rm", "-q", "gone.txt")
	commitAll(t, dir, "ours")
	return dir
}

func conflicted(dir string) []string {
	var out []string
	for _, f := range LoadSnapshot(dir).Files {
		if f.Conflicted {
			out = append(out, f.Path)
		}
	}
	slices.Sort(out)
	return out
}

func readFile(t *testing.T, dir, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		return "(gone)"
	}
	return string(b)
}

// Whatever editor the user's shell exports, finishing an operation never waits
// for one or fails on it.
func brokenEditors(t *testing.T) {
	t.Setenv("GIT_EDITOR", "false")
	t.Setenv("GIT_SEQUENCE_EDITOR", "false")
	t.Setenv("EDITOR", "false")
}

func TestAMergeConflictFromStartToFinish(t *testing.T) {
	for _, tc := range []struct{ side, text, gone, left string }{
		{"ours", "ours\n", "(gone)", "ours\n"},
		{"theirs", "theirs\n", "theirs\n", "(gone)"},
	} {
		t.Run(tc.side, func(t *testing.T) {
			dir := conflictRepo(t)
			brokenEditors(t)
			if _, _, err := run(dir, timeoutMutate, "merge", "other"); err == nil {
				t.Fatal("expected a conflict")
			}
			snap := LoadSnapshot(dir)
			files := conflicted(dir)
			if snap.InProgress != "merge" || !slices.Equal(files, []string{"gone.txt", "left.txt", "text.txt"}) {
				t.Fatalf("in progress %q, conflicted %v", snap.InProgress, files)
			}
			if r := ContinueOperation(dir); r.OK {
				t.Fatal("continued with conflicts left")
			}
			if r := ResolveConflict(dir, files, tc.side); !r.OK {
				t.Fatalf("resolve: %+v", r)
			}
			got := [3]string{readFile(t, dir, "text.txt"), readFile(t, dir, "gone.txt"), readFile(t, dir, "left.txt")}
			if want := [3]string{tc.text, tc.gone, tc.left}; got != want {
				t.Fatalf("got %q, want %q", got, want)
			}
			if left := conflicted(dir); len(left) > 0 {
				t.Fatalf("still conflicted: %v", left)
			}
			if r := ContinueOperation(dir); !r.OK {
				t.Fatalf("continue: %+v", r)
			}
			if snap := LoadSnapshot(dir); snap.InProgress != "" || snap.Dirty {
				t.Fatalf("after: %+v", snap)
			}
			if subject := gitOut(t, dir, "log", "-1", "--format=%s"); subject != "Merge branch 'other'" {
				t.Fatalf("subject %q", subject)
			}
		})
	}
}

// Settled by hand and asked again (a click on a list a moment old): what the
// user wrote stays.
func TestResolveConflictLeavesASettledFileAlone(t *testing.T) {
	dir := conflictRepo(t)
	gitCmdFails(t, dir, "merge", "other")
	writeFile(t, dir, "text.txt", "by hand\n")
	if r := Stage(dir, "text.txt"); !r.OK {
		t.Fatalf("stage: %+v", r)
	}
	if r := ResolveConflict(dir, []string{"text.txt"}, "theirs"); !r.OK {
		t.Fatalf("resolve: %+v", r)
	}
	if got := readFile(t, dir, "text.txt"); got != "by hand\n" {
		t.Fatalf("lost: %q", got)
	}
}

func TestAbortPutsTheBranchBack(t *testing.T) {
	dir := conflictRepo(t)
	gitCmdFails(t, dir, "merge", "other")
	if r := AbortOperation(dir); !r.OK {
		t.Fatalf("abort: %+v", r)
	}
	if snap := LoadSnapshot(dir); snap.InProgress != "" || snap.Dirty {
		t.Fatalf("after: %+v", snap)
	}
	if got := readFile(t, dir, "text.txt"); got != "ours\n" {
		t.Fatalf("text %q", got)
	}
}

func TestContinueARebaseAndACherryPick(t *testing.T) {
	for _, op := range []string{"rebase", "cherry-pick"} {
		t.Run(op, func(t *testing.T) {
			dir := newRepo(t)
			writeFile(t, dir, "a.txt", "base\n")
			commitAll(t, dir, "base")
			gitCmd(t, dir, "checkout", "-b", "other")
			writeFile(t, dir, "a.txt", "theirs\n")
			commitAll(t, dir, "theirs")
			gitCmd(t, dir, "checkout", "main")
			writeFile(t, dir, "a.txt", "ours\n")
			commitAll(t, dir, "ours")
			brokenEditors(t)
			if op == "cherry-pick" {
				if r := CherryPickCommit(dir, gitOut(t, dir, "rev-parse", "other")); r.OK {
					t.Fatal("expected a conflict")
				}
			} else if _, _, err := run(dir, timeoutMutate, "rebase", "other"); err == nil {
				t.Fatal("expected a conflict")
			}
			if got := LoadSnapshot(dir).InProgress; got != op {
				t.Fatalf("in progress %q", got)
			}
			writeFile(t, dir, "a.txt", "both\n")
			if r := Stage(dir, "a.txt"); !r.OK {
				t.Fatalf("stage: %+v", r)
			}
			if r := ContinueOperation(dir); !r.OK {
				t.Fatalf("continue: %+v", r)
			}
			if snap := LoadSnapshot(dir); snap.InProgress != "" || snap.Dirty {
				t.Fatalf("after: %+v", snap)
			}
		})
	}
}

func gitCmdFails(t *testing.T, dir string, args ...string) {
	t.Helper()
	if _, _, err := run(dir, timeoutMutate, args...); err == nil {
		t.Fatalf("git %v: expected it to stop", args)
	}
}
