package main

import (
	"time"

	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/project"
	"qterm/internal/symbols"
)

func (a *App) ListProjects() []config.ProjectMeta {
	if a.projects == nil {
		return []config.ProjectMeta{}
	}
	list := a.projects.List()
	out := make([]config.ProjectMeta, len(list))
	copy(out, list)
	for i := range out {
		if out[i].AddedAt.IsZero() {
			// Older configs: backfill an added time from config order.
			out[i].AddedAt = time.Unix(0, int64(i+1)*int64(time.Millisecond))
		}
	}
	// Config order is the sidebar order (new projects append; users reorder).
	return out
}

func (a *App) AddProject(path, name string) (config.ProjectMeta, error) {
	p, err := a.projects.Add(path, name)
	if err == nil && a.app != nil {
		a.emit("projects:changed")
	}
	return p, err
}

func (a *App) RemoveProject(id string) error {
	var oldPath string
	if p, ok := a.projects.Get(id); ok {
		oldPath = p.Path
	}
	var sessionIDs []string
	if a.store != nil {
		for _, s := range a.store.Get().Sessions {
			if s.ProjectID == id {
				sessionIDs = append(sessionIDs, s.ID)
			}
		}
	}
	if err := a.projects.Remove(id); err != nil {
		return err
	}
	for _, sid := range sessionIDs {
		a.stopSession(sid)
	}
	if oldPath != "" {
		fsx.InvalidateFileCache(oldPath)
		symbols.Invalidate(oldPath)
	}
	a.LspShutdown(id)
	if a.app != nil {
		a.emit("projects:changed")
		a.emit("sessions:changed")
	}
	return nil
}

func (a *App) RenameProject(id, name string) error {
	err := a.projects.Rename(id, name)
	if err == nil && a.app != nil {
		a.emit("projects:changed")
	}
	return err
}

func (a *App) PickFolder() (string, error) {
	return a.openDirectoryDialog("Select project folder")
}

func (a *App) UpdateProjectWorktreePrefs(id, setup, cleanup, shared string) error {
	return a.projects.UpdateWorktreePrefs(id, project.WorktreePrefs{
		Setup: setup, Cleanup: cleanup, Shared: shared,
	})
}

func (a *App) GetGitStatus(path string) git.Status {
	return git.Probe(path)
}

func (a *App) GetGitSnapshot(path string) git.Snapshot {
	return git.LoadSnapshot(path)
}

func (a *App) ListGitBranches(path string) []git.Branch {
	return git.ListBranches(path)
}

func (a *App) GitFetch(path string) git.Result {
	return git.Fetch(path)
}

func (a *App) GitPull(path string) git.Result {
	return git.Pull(path)
}

func (a *App) GitPush(path string) git.Result {
	return git.Push(path)
}

func (a *App) GitStage(path, file string) git.Result {
	return git.Stage(path, file)
}

func (a *App) GitUnstage(path, file string) git.Result {
	return git.Unstage(path, file)
}

func (a *App) GitStageAll(path string) git.Result {
	return git.StageAll(path)
}

func (a *App) GitUnstageAll(path string) git.Result {
	return git.UnstageAll(path)
}

func (a *App) GitCommit(path, message string) git.Result {
	return git.Commit(path, message)
}

func (a *App) GitCheckout(path, branch string) git.Result {
	return git.Checkout(path, branch)
}

func (a *App) GitCreateBranch(path, name string) git.Result {
	return git.CreateBranch(path, name)
}

func (a *App) GitDeleteBranch(path, name string, force bool) git.Result {
	return git.DeleteBranch(path, name, force)
}

func (a *App) GitDiscard(path, file string, staged bool) git.Result {
	return git.Discard(path, file, staged)
}

func (a *App) GitDiscardAll(path string) git.Result {
	return git.DiscardAll(path)
}

func (a *App) ListGitStashes(path string) []git.StashEntry {
	return git.ListStashes(path)
}

func (a *App) GitStash(path, message string) git.Result {
	return git.Stash(path, message)
}

func (a *App) GitStashPop(path, ref string) git.Result {
	return git.StashPop(path, ref)
}

func (a *App) GitStashApply(path, ref string) git.Result {
	return git.StashApply(path, ref)
}

func (a *App) GitStashDrop(path, ref string) git.Result {
	return git.StashDrop(path, ref)
}

func (a *App) ListGitWorktrees(path string) []git.Worktree {
	return git.ListWorktrees(path)
}

func (a *App) ListGitBranchSet(path string) git.BranchSet {
	return git.ListBranchSet(path)
}

func (a *App) SuggestGitWorktree(path string) git.WorktreeSuggest {
	return git.SuggestWorktree(path)
}

func (a *App) GitAddWorktree(path, branch string) git.WorktreeAddResult {
	return git.AddWorktree(path, branch)
}

func (a *App) GitCreateWorktree(path string, opts git.WorktreeAddOptions) git.WorktreeAddResult {
	return git.AddWorktreeOpts(path, opts)
}

func (a *App) GitRemoveWorktree(path, worktreePath string, force bool) git.Result {
	return git.RemoveWorktree(path, worktreePath, force)
}

func (a *App) GitPruneWorktrees(path string) git.Result {
	return git.PruneWorktrees(path)
}
