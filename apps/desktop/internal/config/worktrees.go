package config

const (
	// DefaultWorktreeInactiveDays is how long a worktree goes unused before it
	// counts as left behind, until the user says otherwise.
	DefaultWorktreeInactiveDays = 30
	// MaxWorktreeInactiveDays is the longest that can be picked.
	MaxWorktreeInactiveDays = 365
)

// WorktreeCleanup is which worktrees the app removes by itself. All of it is
// off until the user turns it on.
type WorktreeCleanup struct {
	// Merged: those whose work is all in the default branch.
	Merged bool `json:"merged,omitempty"`
	// Unchanged: those nothing was ever committed in.
	Unchanged bool `json:"unchanged,omitempty"`
	// InactiveDays: those not used for this many days. 0 is off.
	InactiveDays int `json:"inactiveDays,omitempty"`
}

// WorktreeCleanupRun is what the app last removed by itself.
type WorktreeCleanupRun struct {
	At      int64             `json:"at"`
	Removed []RemovedWorktree `json:"removed"`
}

// RemovedWorktree is one of them, by what the user knows it as.
type RemovedWorktree struct {
	Project string `json:"project"`
	Branch  string `json:"branch"`
}

// WorktreeCleanupRules are the rules as they are set.
func WorktreeCleanupRules(cfg AppConfig) WorktreeCleanup {
	if cfg.WorktreeCleanup == nil {
		return WorktreeCleanup{}
	}
	rules := *cfg.WorktreeCleanup
	rules.InactiveDays = ClampWorktreeInactiveDays(rules.InactiveDays)
	return rules
}

// ClampWorktreeInactiveDays keeps the days in range, 0 being off.
func ClampWorktreeInactiveDays(days int) int {
	return min(max(days, 0), MaxWorktreeInactiveDays)
}
