package git

import "strings"

// WorktreeRemoveOptions is how a linked worktree goes.
type WorktreeRemoveOptions struct {
	// Force discards uncommitted work, and removes a locked worktree.
	Force bool
	// Cleanup is the project's cleanup script, run in the worktree while its
	// directory and processes are still there. "" runs nothing.
	Cleanup string
	// BeforeRemove runs once nothing but the removal is left to do, to stop
	// what still works in the directory.
	BeforeRemove func(wt Worktree)
}

// WorktreeRemoval is how removing one went.
type WorktreeRemoval struct {
	OK bool `json:"ok"`
	// Dirty: it was refused for uncommitted work, before anything was stopped.
	Dirty bool `json:"dirty"`
	// CleanupFailed: the cleanup script failed, so the worktree was kept
	// untouched. What it meant to tear down is still running, which should be
	// seen before the checkout is gone.
	CleanupFailed bool   `json:"cleanupFailed"`
	Error         string `json:"error,omitempty"`
}

const dirtyWorktree = "The worktree has uncommitted changes."

// RemoveWorktree deletes a linked worktree. The branch stays.
func RemoveWorktree(path, worktreePath string, opts WorktreeRemoveOptions) WorktreeRemoval {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return WorktreeRemoval{Error: "Not a git repository."}
	}
	wt := worktreeAt(root, strings.TrimSpace(worktreePath))
	switch {
	case strings.TrimSpace(worktreePath) == "" || wt == nil:
		return WorktreeRemoval{Error: "That is not a worktree of this repository."}
	case wt.Main:
		return WorktreeRemoval{Error: "That is the main checkout, not a worktree."}
	case wt.Locked && !opts.Force:
		return WorktreeRemoval{Error: "The worktree is locked."}
	}
	// Asked first: nothing should run or stop for a worktree that stays.
	if !opts.Force && hasUncommitted(wt.Path) {
		return WorktreeRemoval{Dirty: true, Error: dirtyWorktree}
	}
	cmd, err := PrepareCleanupCommand(root, wt.Path, wt.Branch, opts.Cleanup)
	if err != nil {
		return WorktreeRemoval{CleanupFailed: true, Error: err.Error()}
	}
	if cmd != "" {
		if out, errb, err := runShell(wt.Path, timeoutNetwork, cmd); err != nil {
			return WorktreeRemoval{CleanupFailed: true, Error: scriptError(out, errb, err)}
		}
	}
	if opts.BeforeRemove != nil {
		opts.BeforeRemove(*wt)
	}
	args := []string{"worktree", "remove"}
	if opts.Force {
		// Twice: a locked worktree needs it.
		args = append(args, "--force", "--force")
	}
	_, errb, err := run(root, timeoutMutate, append(args, wt.Path)...)
	switch {
	case err == nil:
		return WorktreeRemoval{OK: true}
	case isDirtyWorktree(errb):
		return WorktreeRemoval{Dirty: true, Error: dirtyWorktree}
	case strings.TrimSpace(errb) != "":
		return WorktreeRemoval{Error: strings.TrimSpace(errb)}
	}
	return WorktreeRemoval{Error: err.Error()}
}

// hasUncommitted reports changed or untracked files. A directory git can't
// read is left to the removal itself to refuse.
func hasUncommitted(dir string) bool {
	out, _, err := runRead(dir, timeoutQuick, "status", "--porcelain", "--untracked-files=normal")
	return err == nil && strings.TrimSpace(out) != ""
}

// scriptErrorTail is how much of a failed script's output says what went wrong.
const scriptErrorTail = 1200

func scriptError(stdout, stderr string, err error) string {
	text := strings.TrimSpace(stderr)
	if text == "" {
		text = strings.TrimSpace(stdout)
	}
	if text == "" {
		text = err.Error()
	}
	if len(text) > scriptErrorTail {
		text = strings.ToValidUTF8(text[len(text)-scriptErrorTail:], "")
	}
	return text
}
