package main

import (
	"path/filepath"
	"strings"

	"qterm/internal/git"
	"qterm/internal/project"
)

// A checkout is one of the folders a project's files are in: its own, or a
// worktree of its repository. Its id is the project's for its own folder and
// "<project>:<folder>" for a worktree, so all that is kept per project (file
// lists, language servers) is kept per checkout. lib/checkout.ts writes them.

func checkoutID(projectID, worktree string) string {
	if worktree == "" {
		return projectID
	}
	return projectID + ":" + worktree
}

func splitCheckoutID(id string) (projectID, worktree string) {
	projectID, worktree, _ = strings.Cut(id, ":")
	return projectID, worktree
}

// checkoutRoot is a checkout's folder. The folder in an id comes from outside,
// so it has to be a worktree the project really has: anything else, one since
// deleted included, is refused rather than taken for the project's own.
func (a *App) checkoutRoot(id string) (string, bool) {
	if a.projects == nil {
		return "", false
	}
	projectID, worktree := splitCheckoutID(id)
	p, ok := a.projects.Get(projectID)
	if !ok || p.Path == "" {
		return "", false
	}
	if worktree == "" {
		return p.Path, true
	}
	if projectID == project.HomeID {
		return "", false
	}
	root, ok := git.CheckoutOf(p.Path, worktree)
	if !ok || root != filepath.Clean(worktree) {
		return "", false
	}
	return root, true
}

// CheckoutAt is the checkout of a project that folder is in, or "" when it is
// in none of them.
func (a *App) CheckoutAt(projectID, folder string) string {
	if a.projects == nil {
		return ""
	}
	p, ok := a.projects.Get(projectID)
	if !ok || p.Path == "" {
		return ""
	}
	root, ok := git.CheckoutOf(p.Path, folder)
	if !ok {
		return ""
	}
	if root == filepath.Clean(p.Path) {
		return projectID
	}
	return checkoutID(projectID, root)
}

// sessionWorktree is the worktree a session works in, "" for its project's own
// checkout. One whose folder is gone is still named: what it shows then is
// nothing, not the project's files under its name.
func (a *App) sessionWorktree(projectID, cwd string) string {
	if cwd == "" || projectID == "" || projectID == project.HomeID || a.projects == nil {
		return ""
	}
	p, ok := a.projects.Get(projectID)
	if !ok || p.Path == "" || filepath.Clean(p.Path) == filepath.Clean(cwd) {
		return ""
	}
	if !isDir(cwd) {
		return filepath.Clean(cwd)
	}
	root, ok := git.CheckoutOf(p.Path, cwd)
	if !ok || root == filepath.Clean(p.Path) {
		return ""
	}
	return root
}
