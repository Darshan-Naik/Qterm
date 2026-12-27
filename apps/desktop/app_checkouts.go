package main

import (
	"path/filepath"
	"strings"
	"sync"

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
	if !ok || root != realFolder(worktree) {
		return "", false
	}
	return root, true
}

func realFolder(path string) string {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		return real
	}
	return filepath.Clean(path)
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

// maxWorktreeReads is how many repositories are asked for their worktrees at once.
const maxWorktreeReads = 4

// ProjectWorktrees is every project's worktrees a user can go to, by project
// id. Projects with none are left out, and git isn't run for them.
func (a *App) ProjectWorktrees() map[string][]git.Worktree {
	out := map[string][]git.Worktree{}
	if a.projects == nil {
		return out
	}
	var mu sync.Mutex
	var reads sync.WaitGroup
	slots := make(chan struct{}, maxWorktreeReads)
	for _, p := range a.projects.List() {
		if p.ID == project.HomeID || p.Path == "" || !git.HasWorktrees(p.Path) {
			continue
		}
		reads.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			var own []git.Worktree
			for _, wt := range a.ListGitWorktrees(p.Path) {
				if !wt.Main && !wt.Bare && !wt.Prunable && wt.Path != p.Path {
					own = append(own, wt)
				}
			}
			if len(own) > 0 {
				mu.Lock()
				out[p.ID] = own
				mu.Unlock()
			}
		})
	}
	reads.Wait()
	return out
}
