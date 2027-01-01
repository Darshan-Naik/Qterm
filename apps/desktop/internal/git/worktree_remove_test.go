package git

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func worktreeRepo(t *testing.T) (root, wt string) {
	t.Helper()
	gitAvail(t)
	root = t.TempDir()
	gitCmd(t, root, "init", "-b", "main")
	gitCmd(t, root, "config", "user.email", "t@t")
	gitCmd(t, root, "config", "user.name", "t")
	// Whoever runs this may have hooks that leave files of their own.
	gitCmd(t, root, "config", "core.hooksPath", os.DevNull)
	gitCmd(t, root, "commit", "--allow-empty", "-m", "first")
	added := AddWorktree(root, "feat")
	if !added.OK {
		t.Fatalf("add: %+v", added)
	}
	return root, added.Path
}

func TestRemoveWorktreeRefusesUncommittedWorkBeforeTouchingAnything(t *testing.T) {
	root, wt := worktreeRepo(t)
	if err := os.WriteFile(filepath.Join(wt, "new.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	stopped := false
	mark := filepath.Join(root, "ran")
	opts := WorktreeRemoveOptions{Cleanup: "touch '" + mark + "'", BeforeRemove: func(Worktree) { stopped = true }}
	r := RemoveWorktree(root, wt, opts)
	if r.OK || !r.Dirty || stopped || exists(mark) || !exists(wt) {
		t.Fatalf("got %+v, stopped %v, cleanup ran %v", r, stopped, exists(mark))
	}
	opts.Force = true
	if r = RemoveWorktree(root, wt, opts); !r.OK || !stopped || !exists(mark) || exists(wt) {
		t.Fatalf("forced: %+v", r)
	}
}

func TestRemoveWorktreeKeepsItWhenCleanupFails(t *testing.T) {
	root, wt := worktreeRepo(t)
	stopped := false
	r := RemoveWorktree(root, wt, WorktreeRemoveOptions{
		Cleanup:      "echo 'database is busy' >&2; exit 3",
		BeforeRemove: func(Worktree) { stopped = true },
	})
	if r.OK || !r.CleanupFailed || r.Dirty || stopped || !exists(wt) {
		t.Fatalf("got %+v, stopped %v", r, stopped)
	}
	if !strings.Contains(r.Error, "database is busy") {
		t.Fatalf("the script's own words are lost: %q", r.Error)
	}
}

func TestRemoveWorktreeLocked(t *testing.T) {
	root, wt := worktreeRepo(t)
	gitCmd(t, root, "worktree", "lock", wt)
	if r := RemoveWorktree(root, wt, WorktreeRemoveOptions{}); r.OK || r.Dirty || r.Error == "" {
		t.Fatalf("got %+v", r)
	}
	if r := RemoveWorktree(root, wt, WorktreeRemoveOptions{Force: true}); !r.OK {
		t.Fatalf("forced: %+v", r)
	}
}

func TestRemoveWorktreeOnlyLinkedOnes(t *testing.T) {
	root, _ := worktreeRepo(t)
	for _, path := range []string{"", root, t.TempDir()} {
		if r := RemoveWorktree(root, path, WorktreeRemoveOptions{Force: true}); r.OK || r.Error == "" {
			t.Fatalf("%q: %+v", path, r)
		}
	}
	if !exists(root) {
		t.Fatal("the main checkout is gone")
	}
}
