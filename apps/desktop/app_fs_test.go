package main

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/project"
)

func TestResolveMentionedFilesLooksInTheCheckoutTheSessionIsIn(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	base := t.TempDir()
	repo, elsewhere := filepath.Join(base, "repo"), filepath.Join(base, "elsewhere")
	inside, outside := filepath.Join(repo, ".worktree", "fix"), filepath.Join(base, "fix-2")
	for _, dir := range []string{repo, inside, outside, elsewhere} {
		if err := os.MkdirAll(filepath.Join(dir, "src"), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "src", "app.ts"), nil, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { fsx.InvalidateFileCache(dir) })
	}
	if err := os.Mkdir(filepath.Join(repo, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, dir := range []string{inside, outside} {
		if err := os.WriteFile(filepath.Join(dir, ".git"), []byte("gitdir: x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Repo", Path: repo}}
	})
	a := &App{store: store, projects: project.NewService(store)}

	for _, c := range []struct{ cwd, want string }{
		{inside, filepath.Join(inside, "src", "app.ts")},
		{outside, filepath.Join(outside, "src", "app.ts")},
		{elsewhere, ""},
	} {
		if got := a.ResolveMentionedFiles(c.cwd, []string{"app.ts"}); got[0] != c.want {
			t.Errorf("from %s: got %q, want %q", c.cwd, got[0], c.want)
		}
	}
	if root := a.projectRootOf(filepath.Join(repo, "src")); root != repo {
		t.Errorf("a folder of the project: %q", root)
	}
}
