package main

import (
	"qterm/internal/git"
	"qterm/internal/pullrequest"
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

func (a *App) ListPullRequestThreads(path string, number int) pullrequest.ThreadsResult {
	return pullrequest.ListReviewThreads(path, number)
}

func (a *App) CommentPullRequestLine(path string, number int, target pullrequest.LineCommentTarget, body string) pullrequest.ActionResult {
	return pullrequest.CommentOnLine(path, number, target, body)
}

func (a *App) GetPullRequestDiff(path string, number int, file string) pullrequest.DiffResult {
	return pullrequest.GetDiff(path, number, file)
}

func (a *App) GetPullRequestHeadCommit(path string, number int) string {
	sha, _ := pullrequest.HeadCommitSHA(path, number)
	return sha
}
