package main

import (
	"slices"
	"strings"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
	"qterm/internal/project"
)

// Making worktrees for agents, with what the project shares with them and its
// setup script. The errors are for the agent that asked.

type worktreeRequest struct {
	ProjectID string
	// Branch is checked out when it exists and made otherwise. Empty takes a
	// free name.
	Branch string
	// From is what a new branch starts at; empty is HEAD.
	From string
	Path string
	// NoSetup leaves the project's setup script unrun.
	NoSetup bool
}

type madeWorktree struct {
	git.WorktreeAddResult
	// NewBranch: the branch was made with it.
	NewBranch bool
}

// worktreeProject is a project that can have worktrees.
func (a *App) worktreeProject(projectID string) (config.ProjectMeta, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" || projectID == project.HomeID || a.projects == nil {
		return config.ProjectMeta{}, control.Fail("Pick a project (not Home) for worktrees.")
	}
	p, ok := a.projects.Get(projectID)
	if !ok || strings.TrimSpace(p.Path) == "" {
		return config.ProjectMeta{}, control.Fail("Project not found.")
	}
	return p, nil
}

// createWorktree makes one, for the session by. A bot's is the app's to take
// away again once nothing uses it.
func (a *App) createWorktree(by string, req worktreeRequest) (madeWorktree, error) {
	p, err := a.worktreeProject(req.ProjectID)
	if err != nil {
		return madeWorktree{}, err
	}
	opts := git.WorktreeAddOptions{Path: req.Path, NewBranch: req.Branch, Commitish: req.From, Shared: p.WorktreeShared}
	if !req.NoSetup {
		opts.SetupScript = p.WorktreeSetup
	}
	switch {
	case req.Branch != "" && slices.Contains(git.ListBranchSet(p.Path).Local, req.Branch):
		// Git refuses to create a branch again.
		opts.NewBranch, opts.Commitish = "", req.Branch
	case req.Branch == "" && req.Path == "" && req.From == "":
		sug := git.SuggestWorktree(p.Path)
		opts.NewBranch, opts.Path = sug.Branch, sug.Path
	}
	res := a.GitCreateWorktree(p.Path, opts)
	if !res.OK {
		msg := strings.TrimSpace(res.Stderr)
		if msg == "" {
			msg = "Could not create worktree."
		}
		return madeWorktree{}, control.Fail(msg)
	}
	if res.Setup != "" && res.Path != "" {
		go runWorktreeSetup(res.Path, res.Setup)
	}
	if bot, ok := a.botForOwnSession(by); ok && res.Path != "" {
		a.noteBotWorktree(bot.ID, res.Path)
	}
	return madeWorktree{WorktreeAddResult: res, NewBranch: opts.NewBranch != ""}, nil
}

// checkoutOf is where a branch is worked on in a project: the checkout that has
// it already, or a worktree made for it.
func (a *App) checkoutOf(by, projectID, branch string) (spawnPlace, error) {
	p, err := a.worktreeProject(projectID)
	if err != nil {
		return spawnPlace{}, err
	}
	for _, wt := range git.ListWorktrees(p.Path) {
		if wt.Branch == branch && !wt.Bare && !wt.Prunable {
			return spawnPlace{projectID: p.ID, cwd: wt.Path}, nil
		}
	}
	made, err := a.createWorktree(by, worktreeRequest{ProjectID: p.ID, Branch: branch})
	if err != nil {
		return spawnPlace{}, err
	}
	return spawnPlace{projectID: p.ID, cwd: made.Path}, nil
}
