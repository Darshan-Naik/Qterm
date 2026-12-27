package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/project"
)

func TestFilesFollowTheCheckout(t *testing.T) {
	a, root, wt := worktreeApp(t)
	write := func(path, text string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(root, "a.txt"), "main needle")
	write(filepath.Join(wt, "a.txt"), "feature needle")
	write(filepath.Join(wt, "only-here.go"), "package x\n\nfunc OnlyHere() {}\n")
	id := checkoutID("p", wt)

	if got := a.FsReadFile("p", "a.txt").Content; got != "main needle" {
		t.Fatalf("project: %q", got)
	}
	if got := a.FsReadFile(id, "a.txt").Content; got != "feature needle" {
		t.Fatalf("worktree: %q", got)
	}
	if files := a.FsListFiles(id); !slices.Contains(files, "only-here.go") {
		t.Fatalf("files: %v", files)
	}
	if files := a.FsListFiles("p"); slices.Contains(files, "only-here.go") {
		t.Fatalf("the worktree's files are listed as the project's: %v", files)
	}
	if hits := a.FsSearchInFiles(id, "needle", fsx.SearchOptions{}); len(hits) != 1 || hits[0].Snippet != "feature needle" {
		t.Fatalf("search: %+v", hits)
	}
	if found := a.ListProjectSymbols(id); len(found) != 1 || found[0].Name != "OnlyHere" {
		t.Fatalf("symbols: %+v", found)
	}
	if r := a.FsRename(id, "a.txt", "b.txt"); !r.OK {
		t.Fatalf("rename: %+v", r)
	}
	if _, err := os.Stat(filepath.Join(root, "a.txt")); err != nil {
		t.Fatal("the main checkout's file was renamed")
	}
	if r := a.FsReadFile(id, "../../a.txt"); r.Kind != "error" {
		t.Fatalf("read out of the worktree: %+v", r)
	}
}

func TestCheckoutRootRefusesWhatIsNotAWorktree(t *testing.T) {
	a, root, wt := worktreeApp(t)
	sub := filepath.Join(wt, "sub")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, folder := range []string{t.TempDir(), "/", sub, filepath.Join(root, ".worktree"), filepath.Join(root, ".worktree", "gone"), "relative"} {
		if got, ok := a.checkoutRoot(checkoutID("p", folder)); ok {
			t.Errorf("%s was taken as %s", folder, got)
		}
	}
	if _, ok := a.checkoutRoot(checkoutID(project.HomeID, wt)); ok {
		t.Error("Home has no worktrees")
	}
	if _, ok := a.checkoutRoot(checkoutID("nope", wt)); ok {
		t.Error("an unknown project has no worktrees")
	}
	if got, ok := a.checkoutRoot(checkoutID("p", wt)); !ok || got != wt {
		t.Errorf("the worktree: %q %v", got, ok)
	}

	if got := a.CheckoutAt("p", sub); got != checkoutID("p", wt) {
		t.Errorf("a folder in the worktree is in %q", got)
	}
	if got := a.CheckoutAt("p", root); got != "p" {
		t.Errorf("the project's folder is in %q", got)
	}
	if got := a.CheckoutAt("p", t.TempDir()); got != "" {
		t.Errorf("a folder elsewhere is in %q", got)
	}
}

func TestSessionWorktree(t *testing.T) {
	a, root, wt := worktreeApp(t)
	gone := filepath.Join(root, ".worktree", "gone")
	for cwd, want := range map[string]string{
		"":                 "",
		root:               "",
		wt:                 wt,
		gone:               gone,
		t.TempDir():        "",
		root + "/.git/..":  "",
		filepath.Dir(root): "",
	} {
		if got := a.sessionWorktree("p", cwd); got != want {
			t.Errorf("%q: got %q, want %q", cwd, got, want)
		}
	}
}

func TestProjectWorktrees(t *testing.T) {
	a, _, wt := worktreeApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = append(cfg.Projects, config.ProjectMeta{ID: "plain", Path: t.TempDir()})
	})
	got := a.ProjectWorktrees()
	if len(got) != 1 || len(got["p"]) != 1 || realPath(got["p"][0].Path) != realPath(wt) || got["p"][0].Branch != "feat" {
		t.Fatalf("got %+v", got)
	}
}
