package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"qterm/internal/config"
	"qterm/internal/git"
	"qterm/internal/project"
)

func worktreeApp(t *testing.T) (a *App, root, wt string) {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	root = t.TempDir()
	for _, args := range [][]string{
		{"init", "-b", "main"}, {"config", "user.email", "t@t"}, {"config", "user.name", "t"},
		// Whoever runs this may have hooks that leave files of their own.
		{"config", "core.hooksPath", os.DevNull},
		{"commit", "--allow-empty", "-m", "first"},
	} {
		cmd := exec.Command("git", args...)
		cmd.Dir = root
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	added := git.AddWorktree(root, "feat")
	if !added.OK {
		t.Fatalf("add: %+v", added)
	}
	a, _ = activityApp(t, func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p", Path: root, WorktreeCleanup: "echo cleaned > \"$QTERM_ROOT_PATH/cleaned\""}}
		cfg.Sessions = []config.SessionMeta{
			{ID: "chat", Kind: "agent", View: "chat", AdapterID: "claude", ProjectID: "p", Cwd: added.Path},
			{ID: "shell", ProjectID: "p", Cwd: filepath.Join(added.Path, "sub")},
			{ID: "root", Kind: "agent", View: "chat", AdapterID: "claude", ProjectID: "p", Cwd: root},
		}
	})
	a.projects = project.NewService(a.store)
	a.chat.SetWorking("chat", true)
	return a, root, added.Path
}

func TestRemoveWorktreeStopsWhatWorksInIt(t *testing.T) {
	a, root, wt := worktreeApp(t)
	if r := a.RemoveWorktree(root, wt, WorktreeRemoveChoice{}); !r.OK {
		t.Fatalf("got %+v", r)
	}
	if _, err := os.Stat(filepath.Join(root, "cleaned")); err != nil {
		t.Fatal("the cleanup script didn't run")
	}
	if meta, ok := a.sessionMeta("chat"); !ok || !meta.Archived {
		t.Fatalf("chat: %+v %v", meta, ok)
	}
	if a.activity.State("chat").Working {
		t.Fatal("its agent still counts as working")
	}
	if _, ok := a.sessionMeta("shell"); ok {
		t.Fatal("the terminal stayed in a folder that is gone")
	}
	if meta, _ := a.sessionMeta("root"); meta.Archived {
		t.Fatal("a session outside the worktree was stopped")
	}
}

func TestRemoveWorktreeToolRefusesBeforeStoppingAnything(t *testing.T) {
	a, _, wt := worktreeApp(t)
	h := &controlHost{app: a}
	args := map[string]any{"projectId": "p", "path": wt}
	if _, err := h.RemoveWorktree("chat", args); err == nil {
		t.Fatal("an agent removed the worktree it runs in")
	}
	if err := os.WriteFile(filepath.Join(wt, "new.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := h.RemoveWorktree("root", args); err == nil {
		t.Fatal("uncommitted work was thrown away")
	}
	if !a.activity.State("chat").Working {
		t.Fatal("a session was stopped for a worktree that stayed")
	}
	if err := os.Remove(filepath.Join(wt, "new.txt")); err != nil {
		t.Fatal(err)
	}
	if _, err := h.RemoveWorktree("root", args); err != nil {
		t.Fatal(err)
	}
}

func TestUsableCwdFallsBackToTheProject(t *testing.T) {
	a, root, wt := worktreeApp(t)
	if got := a.usableCwd(wt, "p"); got != wt {
		t.Fatalf("got %q", got)
	}
	if got := a.usableCwd(filepath.Join(root, "gone"), "p"); got != root {
		t.Fatalf("got %q", got)
	}
	if got := a.usableCwd("", ""); got == "" {
		t.Fatal("nowhere to start")
	}
}
