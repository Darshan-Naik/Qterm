package main

import (
	"qterm/internal/commitmsg"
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

// GenerateGitCommitMessage asks the default agent CLI (else the first one
// installed) to write a message for the staged diff.
func (a *App) GenerateGitCommitMessage(path string) commitmsg.Result {
	return commitmsg.Generate(path, a.defaultAdapterID())
}

func (a *App) GetGitCommitDetail(path, hash string) git.CommitDetail {
	return git.GetCommitDetail(path, hash)
}

func (a *App) GitCheckoutCommit(path, hash string) git.Result {
	return git.CheckoutCommit(path, hash)
}

func (a *App) GitCheckoutRemoteBranch(path, remoteBranch string) git.Result {
	return git.CheckoutRemoteBranch(path, remoteBranch)
}

func (a *App) GitRevertCommit(path, hash string) git.Result {
	return git.RevertCommit(path, hash)
}

func (a *App) GitCherryPickCommit(path, hash string) git.Result {
	return git.CherryPickCommit(path, hash)
}

func (a *App) GitCreateBranchAt(path, name, hash string) git.Result {
	return git.CreateBranchAt(path, name, hash)
}

func (a *App) GitCreateTag(path, name, hash, message string) git.Result {
	return git.CreateTag(path, name, hash, message)
}

func (a *App) GitPushTag(path, name string) git.Result {
	return git.PushTag(path, name)
}

func (a *App) GitUndoLastCommit(path string) git.Result {
	return git.UndoLastCommit(path)
}

func (a *App) GitStagePaths(path string, files []string) git.Result {
	return git.StagePaths(path, files)
}

func (a *App) GitUnstagePaths(path string, files []string) git.Result {
	return git.UnstagePaths(path, files)
}

func (a *App) GitDiscardPaths(path string, files []string, staged bool) git.Result {
	return git.DiscardPaths(path, files, staged)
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
