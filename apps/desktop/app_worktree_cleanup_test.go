package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"qterm/internal/config"
)

// idleWorktreeApp has one project with a worktree nobody works in.
func idleWorktreeApp(t *testing.T) (a *App, root, wt string) {
	t.Helper()
	a, root, wt = worktreeApp(t)
	a.chat.SetWorking("chat", false)
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions = nil })
	return a, root, wt
}

func inRepo(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

func writeIn(t *testing.T, dir, name, text string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func reviewOf(t *testing.T, a *App, path string, now time.Time) WorktreeRow {
	t.Helper()
	for _, f := range a.worktreesToReview() {
		if realPath(f.tree.Path) == realPath(path) {
			return a.worktreeRow(f, now)
		}
	}
	t.Fatalf("%s isn't listed", path)
	return WorktreeRow{}
}

const (
	twoDays   = 48 * time.Hour
	fortyDays = 40 * 24 * time.Hour
)

func TestWorktreeReviewSaysWhatEachIsAndWhatKeepsIt(t *testing.T) {
	a, root, wt := idleWorktreeApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		// The same repository again, and one with no worktrees.
		cfg.Projects = append(cfg.Projects, config.ProjectMeta{ID: "again", Path: root}, config.ProjectMeta{ID: "plain", Path: t.TempDir()})
	})
	rows, err := a.WorktreeReview()
	if err != nil || len(rows) != 1 {
		t.Fatalf("got %+v, %v", rows, err)
	}
	r := rows[0]
	if r.ProjectID != "p" || r.Root != root || r.Branch != "feat" || r.State != worktreeUnchanged || len(r.Keeps) > 0 {
		t.Fatalf("got %+v", r)
	}
	if len(r.Matches) > 0 {
		t.Fatal("one made just now would go")
	}
	if r = reviewOf(t, a, wt, time.Now().Add(twoDays)); !slices.Equal(r.Matches, []string{worktreeUnchanged}) {
		t.Fatalf("two days on: %+v", r)
	}

	writeIn(t, wt, "a.txt", "a")
	if r = reviewOf(t, a, wt, time.Now().Add(twoDays)); !slices.Equal(r.Keeps, []string{"Uncommitted changes"}) || len(r.Matches) > 0 {
		t.Fatalf("with work in it: %+v", r)
	}
	inRepo(t, wt, "add", ".")
	inRepo(t, wt, "commit", "-m", "a")
	if r = reviewOf(t, a, wt, time.Now().Add(fortyDays)); r.State != worktreeInactive || !slices.Equal(r.Keeps, []string{"1 commit not pushed"}) || len(r.Matches) > 0 {
		t.Fatalf("committed, long ago: %+v", r)
	}
	inRepo(t, root, "merge", "--squash", "feat")
	inRepo(t, root, "commit", "-m", "a (#1)")
	if r = reviewOf(t, a, wt, time.Now().Add(twoDays)); r.State != worktreeMerged || !slices.Equal(r.Matches, []string{worktreeMerged}) {
		t.Fatalf("squashed: %+v", r)
	}
	writeIn(t, root, ".git/info/exclude", ".env\n/.worktree/\n")
	writeIn(t, wt, ".env", "KEY=mine")
	if r = reviewOf(t, a, wt, time.Now().Add(twoDays)); r.State != worktreeMerged || !slices.Equal(r.Keeps, []string{"Has its own .env"}) || len(r.Matches) > 0 {
		t.Fatalf("with an edited .env: %+v", r)
	}
}

func TestTheSweepDoesNothingUntilARuleIsOn(t *testing.T) {
	a, _, wt := idleWorktreeApp(t)
	later := time.Now().Add(twoDays)
	a.sweepWorktrees(later)
	if err := a.SaveWorktreeCleanup(config.WorktreeCleanup{Merged: true}); err != nil {
		t.Fatal(err)
	}
	a.sweepWorktrees(later)
	if !isDir(wt) {
		t.Fatal("removed with no rule about it on")
	}
	if err := a.SaveWorktreeCleanup(config.WorktreeCleanup{Unchanged: true}); err != nil {
		t.Fatal(err)
	}
	a.sweepWorktrees(time.Now())
	if !isDir(wt) {
		t.Fatal("removed on the day it was made")
	}
	a.sweepWorktrees(later)
	if isDir(wt) {
		t.Fatal("still there")
	}
	last := a.store.Get().WorktreeCleanupLast
	if last == nil || len(last.Removed) != 1 || last.Removed[0].Branch != "feat" {
		t.Fatalf("got %+v", last)
	}
}

func TestTheSweepKeepsTheBranch(t *testing.T) {
	a, root, _ := idleWorktreeApp(t)
	_ = a.SaveWorktreeCleanup(config.WorktreeCleanup{Unchanged: true})
	a.sweepWorktrees(time.Now().Add(twoDays))
	inRepo(t, root, "rev-parse", "--verify", "refs/heads/feat")
}

func TestTheSweepLeavesAloneWhatWouldBeLost(t *testing.T) {
	everything := config.WorktreeCleanup{Merged: true, Unchanged: true, InactiveDays: 7}
	for name, set := range map[string]func(t *testing.T, a *App, root, wt string){
		"uncommitted work": func(t *testing.T, _ *App, _, wt string) { writeIn(t, wt, "a.txt", "a") },
		"its own .env": func(t *testing.T, _ *App, root, wt string) {
			writeIn(t, root, ".git/info/exclude", ".env\n/.worktree/\n")
			writeIn(t, wt, ".env", "KEY=mine")
		},
		"commits not pushed": func(t *testing.T, _ *App, _, wt string) {
			inRepo(t, wt, "commit", "--allow-empty", "-m", "mine")
		},
		"a lock": func(t *testing.T, _ *App, root, wt string) { inRepo(t, root, "worktree", "lock", wt) },
		"a session further down in it": func(t *testing.T, a *App, _, wt string) {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				cfg.Sessions = []config.SessionMeta{{ID: "s", ProjectID: "p", Cwd: filepath.Join(wt, "sub")}}
			})
		},
		"a bot's job": func(t *testing.T, a *App, _, wt string) {
			_ = a.store.Update(func(cfg *config.AppConfig) { cfg.BotJobs = []config.BotJobMeta{{ID: "j", Cwd: wt}} })
		},
		"a project of its own": func(t *testing.T, a *App, _, wt string) {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				cfg.Projects = append(cfg.Projects, config.ProjectMeta{ID: "own", Path: wt})
			})
		},
		"unsaved text": func(t *testing.T, a *App, _, wt string) {
			a.SetUnsavedWork("main", true, []UnsavedFile{{Key: filepath.Join(wt, "a.txt"), Path: "a.txt"}})
		},
		"an archived session from today": func(t *testing.T, a *App, _, wt string) {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				cfg.Sessions = []config.SessionMeta{{ID: "s", Cwd: wt, Archived: true, LastActiveAt: time.Now().Add(fortyDays - time.Hour).UnixMilli()}}
			})
		},
	} {
		t.Run(name, func(t *testing.T) {
			a, root, wt := idleWorktreeApp(t)
			_ = a.SaveWorktreeCleanup(everything)
			set(t, a, root, wt)
			a.sweepWorktrees(time.Now().Add(fortyDays))
			if !isDir(wt) {
				t.Fatal("it was removed")
			}
			if last := a.store.Get().WorktreeCleanupLast; last != nil {
				t.Fatalf("said to have removed %+v", last)
			}
		})
	}
}

func TestTheSweepRunsAFailingCleanupScriptOnce(t *testing.T) {
	a, root, wt := idleWorktreeApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects[0].WorktreeCleanup = "echo ran >> \"$QTERM_ROOT_PATH/runs\"; exit 1"
	})
	_ = a.SaveWorktreeCleanup(config.WorktreeCleanup{Unchanged: true})
	later := time.Now().Add(twoDays)
	a.sweepWorktrees(later)
	a.sweepWorktrees(later)
	if runs, _ := os.ReadFile(filepath.Join(root, "runs")); string(runs) != "ran\n" || !isDir(wt) {
		t.Fatalf("ran %q", runs)
	}
	if r := reviewOf(t, a, wt, later); !slices.Equal(r.Keeps, []string{"Its cleanup script failed"}) {
		t.Fatalf("got %+v", r)
	}
}

func TestWorktreeCleanupRulesStayInRange(t *testing.T) {
	a, _, _ := idleWorktreeApp(t)
	_ = a.SaveWorktreeCleanup(config.WorktreeCleanup{InactiveDays: 9999})
	if got := config.WorktreeCleanupRules(a.store.Get()).InactiveDays; got != config.MaxWorktreeInactiveDays {
		t.Fatalf("got %d", got)
	}
	_ = a.SaveWorktreeCleanup(config.WorktreeCleanup{InactiveDays: -3})
	if a.store.Get().WorktreeCleanup != nil {
		t.Fatal("all off is still written down")
	}
}
