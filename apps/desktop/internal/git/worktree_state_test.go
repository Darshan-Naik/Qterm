package git

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func putFile(t *testing.T, dir, name, text string) {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func commitFile(t *testing.T, dir, name, text string) {
	t.Helper()
	putFile(t, dir, name, text)
	gitCmd(t, dir, "add", name)
	gitCmd(t, dir, "commit", "-m", name)
}

func stateOf(t *testing.T, path string) WorktreeState {
	t.Helper()
	at := worktreeAt(path, path)
	if at == nil {
		t.Fatalf("%s isn't a worktree", path)
	}
	s, err := ReadWorktreeState(*at)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestANewWorktreeIsUnchanged(t *testing.T) {
	_, wt := worktreeRepo(t)
	s := stateOf(t, wt)
	if !s.Unchanged || s.Merged || s.Uncommitted || s.Unpushed != 0 || s.OnBase || s.Nested || s.Doing != "" || len(s.OwnFiles) > 0 {
		t.Fatalf("got %+v", s)
	}
	if time.Since(s.LastActive) > time.Minute {
		t.Fatalf("made just now, last active %v", s.LastActive)
	}
	putFile(t, wt, "new.txt", "x")
	if s = stateOf(t, wt); !s.Uncommitted {
		t.Fatal("an untracked file counts as nothing")
	}
}

func TestWorkThatIsNowhereElseIsNotMerged(t *testing.T) {
	root, wt := worktreeRepo(t)
	commitFile(t, wt, "a.txt", "a")
	commitFile(t, root, "b.txt", "b")
	if s := stateOf(t, wt); s.Merged || s.Unchanged || s.Unpushed != 1 {
		t.Fatalf("got %+v", s)
	}
	// Given up, it isn't in the default branch either.
	gitCmd(t, wt, "reset", "--hard", "main")
	if s := stateOf(t, wt); s.Merged || s.Unchanged {
		t.Fatalf("after a reset: %+v", s)
	}
}

func TestMergedHoweverItLanded(t *testing.T) {
	for name, land := range map[string]func(t *testing.T, root, wt string){
		"fast forward": func(t *testing.T, root, _ string) { gitCmd(t, root, "merge", "feat") },
		"merge commit": func(t *testing.T, root, _ string) { gitCmd(t, root, "merge", "--no-ff", "feat") },
		"amended first": func(t *testing.T, root, wt string) {
			gitCmd(t, wt, "commit", "--amend", "-m", "better")
			gitCmd(t, root, "merge", "feat")
		},
		"rebased there": func(t *testing.T, root, _ string) {
			commitFile(t, root, "other.txt", "o")
			gitCmd(t, root, "cherry-pick", "main~1..feat")
		},
		"squashed": func(t *testing.T, root, _ string) {
			commitFile(t, root, "other.txt", "o")
			gitCmd(t, root, "merge", "--squash", "feat")
			gitCmd(t, root, "commit", "-m", "feat (#1)")
			commitFile(t, root, "later.txt", "l")
		},
		"squashed, then brought up to date": func(t *testing.T, root, wt string) {
			gitCmd(t, root, "merge", "--squash", "feat")
			gitCmd(t, root, "commit", "-m", "feat (#1)")
			gitCmd(t, wt, "merge", "--no-edit", "main")
		},
		"squashed, then reset to it": func(t *testing.T, root, wt string) {
			gitCmd(t, root, "merge", "--squash", "feat")
			gitCmd(t, root, "commit", "-m", "feat (#1)")
			gitCmd(t, wt, "reset", "--hard", "main")
		},
	} {
		t.Run(name, func(t *testing.T) {
			root, wt := worktreeRepo(t)
			commitFile(t, root, "start.txt", "s")
			gitCmd(t, wt, "merge", "--ff-only", "main")
			commitFile(t, wt, "a.txt", "a")
			commitFile(t, wt, "b.txt", "b")
			if s := stateOf(t, wt); s.Merged {
				t.Fatal("merged before it was")
			}
			land(t, root, wt)
			if s := stateOf(t, wt); !s.Merged || s.Unchanged {
				t.Fatalf("got %+v", s)
			}
			commitFile(t, wt, "c.txt", "c")
			if s := stateOf(t, wt); s.Merged {
				t.Fatal("still merged with a commit more")
			}
		})
	}
}

func TestReadingAWorktreeWritesNothing(t *testing.T) {
	root, wt := worktreeRepo(t)
	commitFile(t, wt, "a.txt", "a")
	commitFile(t, wt, "b.txt", "b")
	files := func() (n int) {
		_ = filepath.Walk(filepath.Join(root, ".git"), func(string, os.FileInfo, error) error { n++; return nil })
		return n
	}
	before := files()
	stateOf(t, wt)
	if after := files(); after != before {
		t.Fatalf("%d files in .git, was %d", after, before)
	}
}

func TestMergedOnTheRemoteWhileTheLocalBranchIsBehind(t *testing.T) {
	root, wt := worktreeRepo(t)
	remote := filepath.Join(t.TempDir(), "remote.git")
	gitCmd(t, root, "clone", "--bare", root, remote)
	gitCmd(t, root, "remote", "add", "origin", remote)
	gitCmd(t, root, "fetch", "origin")
	gitCmd(t, root, "remote", "set-head", "origin", "main")
	commitFile(t, wt, "a.txt", "a")
	if s := stateOf(t, wt); s.Merged || s.Unpushed != 1 {
		t.Fatalf("before: %+v", s)
	}
	gitCmd(t, wt, "push", "origin", "feat")
	if s := stateOf(t, wt); s.Merged || s.Unpushed != 0 {
		t.Fatalf("pushed: %+v", s)
	}
	gitCmd(t, wt, "push", "origin", "feat:main")
	if s := stateOf(t, wt); !s.Merged {
		t.Fatalf("merged there: %+v", s)
	}
}

func TestADetachedWorktreeSaysWhatIsOnNoBranch(t *testing.T) {
	root, _ := worktreeRepo(t)
	added := AddWorktreeOpts(root, WorktreeAddOptions{Path: ".worktree/loose", Detach: true})
	if !added.OK {
		t.Fatalf("add: %+v", added)
	}
	if s := stateOf(t, added.Path); s.Loose != 0 || !s.Unchanged {
		t.Fatalf("new: %+v", s)
	}
	commitFile(t, added.Path, "a.txt", "a")
	if s := stateOf(t, added.Path); s.Loose != 1 {
		t.Fatalf("committed: %+v", s)
	}
	gitCmd(t, added.Path, "checkout", "--detach", "main")
	if s := stateOf(t, added.Path); s.Loose != 1 || s.Merged || s.Unchanged {
		t.Fatalf("left behind: %+v", s)
	}
	gitCmd(t, added.Path, "branch", "kept", "HEAD@{1}")
	if s := stateOf(t, added.Path); s.Loose != 0 {
		t.Fatalf("on a branch now: %+v", s)
	}
}

func TestOwnFilesAreTheOnesTheMainCheckoutLacks(t *testing.T) {
	root, wt := worktreeRepo(t)
	commitFile(t, root, ".gitignore", ".env*\nnode_modules\n*.log\n.DS_Store\n")
	gitCmd(t, wt, "merge", "--ff-only", "main")
	putFile(t, root, ".env", "KEY=1")
	putFile(t, wt, ".env", "KEY=1")
	putFile(t, wt, "node_modules/x/index.js", "x")
	putFile(t, wt, ".DS_Store", "x")
	if err := os.Symlink(filepath.Join(root, ".env"), filepath.Join(wt, ".env.link")); err != nil {
		t.Fatal(err)
	}
	if s := stateOf(t, wt); len(s.OwnFiles) > 0 || s.Uncommitted {
		t.Fatalf("nothing is its own: %+v", s)
	}
	putFile(t, wt, ".env", "KEY=2")
	putFile(t, wt, "logs/run.log", "only here")
	s := stateOf(t, wt)
	slices.Sort(s.OwnFiles)
	if !slices.Equal(s.OwnFiles, []string{".env", "logs/run.log"}) || s.Uncommitted {
		t.Fatalf("got %+v", s)
	}
}

func TestAnIgnoredFolderIsItsOwnUnlessItIsBuiltOrTheSame(t *testing.T) {
	root, wt := worktreeRepo(t)
	commitFile(t, root, ".gitignore", "data/\ncerts/\nempty/\ndist/\nnode_modules/\n")
	gitCmd(t, wt, "merge", "--ff-only", "main")
	putFile(t, root, "certs/dev.pem", "pem")
	putFile(t, wt, "certs/dev.pem", "pem")
	putFile(t, wt, "dist/app.js", "built")
	putFile(t, wt, "pkg/node_modules/x/index.js", "x")
	putFile(t, wt, "data/.cache/x", "cached")
	if s := stateOf(t, wt); len(s.OwnFiles) > 0 || s.Uncommitted {
		t.Fatalf("nothing is its own: %+v", s)
	}
	putFile(t, wt, "data/app.sqlite", "rows")
	if s := stateOf(t, wt); !slices.Equal(s.OwnFiles, []string{"data/"}) {
		t.Fatalf("its data goes with it: %+v", s)
	}
}

func TestAFileGitWasToldNotToLookAtIsItsOwn(t *testing.T) {
	root, wt := worktreeRepo(t)
	commitFile(t, root, "config.json", "{}")
	gitCmd(t, wt, "merge", "--ff-only", "main")
	for _, flag := range []string{"--skip-worktree", "--assume-unchanged"} {
		putFile(t, wt, "config.json", "{}")
		gitCmd(t, wt, "update-index", flag, "config.json")
		if s := stateOf(t, wt); len(s.OwnFiles) > 0 {
			t.Fatalf("%s, as it was: %+v", flag, s)
		}
		putFile(t, wt, "config.json", `{"mine":1}`)
		if s := stateOf(t, wt); !slices.Equal(s.OwnFiles, []string{"config.json"}) {
			t.Fatalf("%s, changed: %+v", flag, s)
		}
		gitCmd(t, wt, "update-index", "--no-skip-worktree", "--no-assume-unchanged", "config.json")
	}
}

func TestWhatElseKeepsAWorktree(t *testing.T) {
	root, wt := worktreeRepo(t)
	gitCmd(t, root, "worktree", "add", "-b", "inner", filepath.Join(wt, ".worktree", "inner"))
	if s := stateOf(t, wt); !s.Nested {
		t.Fatal("the worktree inside it would go too")
	}
	if s := stateOf(t, filepath.Join(wt, ".worktree", "inner")); s.Nested {
		t.Fatal("the inner one has none in it")
	}

	gitCmd(t, root, "checkout", "-b", "elsewhere")
	gitCmd(t, root, "worktree", "add", filepath.Join(root, ".worktree", "main"), "main")
	if s := stateOf(t, filepath.Join(root, ".worktree", "main")); !s.OnBase || s.Merged || s.Unchanged {
		t.Fatalf("the default branch's own: %+v", s)
	}

	gitCmd(t, wt, "bisect", "start")
	if s := stateOf(t, wt); s.Doing != "bisect" {
		t.Fatalf("got %+v", s)
	}
	if _, err := ReadWorktreeState(Worktree{Path: t.TempDir()}); err == nil {
		t.Fatal("a folder that is no worktree was taken for one")
	}
}
