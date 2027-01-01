package main

import (
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
	"qterm/internal/symbols"
)

// Deleting a worktree, whoever asks: the user, an agent's tool, or the sweep
// of the ones a bot made.

// WorktreeRemoveChoice is what the user agreed to lose.
type WorktreeRemoveChoice struct {
	// Force discards uncommitted work.
	Force bool `json:"force"`
	// SkipCleanup goes ahead without the project's cleanup script.
	SkipCleanup bool `json:"skipCleanup"`
}

// RemoveWorktree deletes a linked worktree of the repository at path: the
// project's cleanup script runs, what still works in the worktree is stopped,
// then the checkout goes. Agent sessions in it move to the archive, where they
// can still be read.
func (a *App) RemoveWorktree(path, worktreePath string, choice WorktreeRemoveChoice) git.WorktreeRemoval {
	opts := git.WorktreeRemoveOptions{Force: choice.Force}
	if !choice.SkipCleanup {
		opts.Cleanup = a.worktreeCleanupFor(path)
	}
	var archived []string
	opts.BeforeRemove = func(wt git.Worktree) {
		archived = a.stopWorkIn(wt.Path)
		fsx.InvalidateFileCache(wt.Path)
		symbols.Invalidate(wt.Path)
		a.stopLanguageServers(func(checkout string) bool {
			_, worktree := splitCheckoutID(checkout)
			return worktree != "" && realPath(worktree) == realPath(wt.Path)
		})
	}
	res := git.RemoveWorktree(path, worktreePath, opts)
	if res.OK {
		a.worktreesStuck.Delete(worktreePath)
	} else {
		// The checkout stayed after all, so its sessions do too.
		for _, id := range archived {
			_, _ = a.UnarchiveSession(id)
		}
	}
	return res
}

func (a *App) worktreeCleanupFor(path string) string {
	for _, p := range a.ListProjects() {
		if p.Path != "" && filepath.Clean(p.Path) == filepath.Clean(path) {
			return p.WorktreeCleanup
		}
	}
	return ""
}

// stopWorkIn stops every session and terminal working in dir before it goes: a
// live shell in a deleted folder is a confusing zombie. Returns the agent
// sessions it archived.
func (a *App) stopWorkIn(dir string) []string {
	var archived []string
	for _, s := range a.sessionsIn(dir) {
		if s.Kind == sessionlaunch.KindAgent || s.AgentSessionID != "" {
			if a.archiveSession(s) == nil {
				archived = append(archived, s.ID)
			}
			continue
		}
		_ = a.killSessionUnchecked(s.ID)
	}
	return archived
}

// sessionsIn is every open session working in dir or below it.
func (a *App) sessionsIn(dir string) []config.SessionMeta {
	if a.store == nil {
		return nil
	}
	dir = realPath(dir)
	var out []config.SessionMeta
	for _, s := range a.store.Get().Sessions {
		if !s.Archived && s.Cwd != "" && sessionContainsPath(dir, realPath(s.Cwd)) {
			out = append(out, s)
		}
	}
	return out
}

// realPath resolves symlinks, as git reports paths (/tmp is /private/tmp).
func realPath(path string) string {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		return real
	}
	return filepath.Clean(path)
}

// usableCwd is where a session's shell can start: its own folder, or its
// project's when that is gone (a worktree deleted outside the app), or home.
func (a *App) usableCwd(cwd, projectID string) string {
	if isDir(cwd) {
		return cwd
	}
	if projectID != "" && projectID != project.HomeID && a.projects != nil {
		if p, ok := a.projects.Get(projectID); ok && isDir(p.Path) {
			return p.Path
		}
	}
	home, _ := os.UserHomeDir()
	return home
}

func isDir(path string) bool {
	if strings.TrimSpace(path) == "" {
		return false
	}
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}
