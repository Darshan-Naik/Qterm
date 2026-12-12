package main

import (
	"qterm/internal/git"
)

func (a *App) GetGitBlame(path, file string) *git.Blame {
	return git.GetBlame(path, file)
}

func (a *App) GetGitFileHistory(path, file string, limit int) []git.FileHistoryEntry {
	return git.GetFileHistory(path, file, limit)
}

func (a *App) GetGitGraph(path string, limit int) git.Graph {
	return git.GetGraph(path, limit)
}

func (a *App) GitResolveConflict(path string, files []string, side string) git.Result {
	return git.ResolveConflict(path, files, side)
}

func (a *App) GitContinueOperation(path string) git.Result {
	return git.ContinueOperation(path)
}

func (a *App) GitAbortOperation(path string) git.Result {
	return git.AbortOperation(path)
}

func (a *App) SuggestGitCommitMessage(path string) git.CommitMessageSuggestion {
	return git.SuggestCommitMessage(path)
}

func (a *App) GitRemoveWorktreeWithCleanup(path, worktreePath string, force bool, cleanupScript string) git.Result {
	return git.RemoveWorktreeWithCleanup(path, worktreePath, force, cleanupScript)
}
