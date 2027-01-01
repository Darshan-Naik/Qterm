package main

import (
	"fmt"
	"slices"
	"strings"

	"qterm/internal/commitmsg"
	"qterm/internal/config"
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

// GenerateGitCommitMessage has a message written for the staged diff, by the
// agent picked for it, else the default one, else the first one installed.
func (a *App) GenerateGitCommitMessage(path string) commitmsg.Result {
	choice := commitmsg.Choice{Agent: a.defaultAdapterID()}
	if c := a.store.Get().CommitMessages; c != nil && !a.isProviderDisabled(c.AdapterID) {
		choice = commitmsg.Choice{Agent: c.AdapterID, Model: c.Model, Effort: c.Effort}
	}
	return commitmsg.Generate(path, choice, a.accountInUseEnv)
}

// CommitMessageAgents are the agents that can write commit messages, by id.
func (a *App) CommitMessageAgents() []string { return commitmsg.Agents() }

// SaveCommitMessageAgent picks who writes commit messages. No agent leaves it to
// the default one.
func (a *App) SaveCommitMessageAgent(pick config.CommitMessageAgent) error {
	pick.AdapterID = strings.TrimSpace(pick.AdapterID)
	if pick.AdapterID != "" && !slices.Contains(commitmsg.Agents(), pick.AdapterID) {
		return fmt.Errorf("That agent can't write commit messages.")
	}
	return a.updateSetting(func(cfg *config.AppConfig) {
		cfg.CommitMessages = nil
		if pick.AdapterID != "" {
			cfg.CommitMessages = &pick
		}
	})
}

func (a *App) GetGitCommitDetail(path, hash string) git.CommitDetail {
	return git.GetCommitDetail(path, hash)
}

// GetGitCommitInfo is one commit's author, time and whole message, for the
// blame hover.
func (a *App) GetGitCommitInfo(path, hash string) git.CommitInfo {
	return git.GetCommitInfo(path, hash)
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
