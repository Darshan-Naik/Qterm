package main

import (
	"cmp"
	"fmt"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
)

// Worktrees pile up once their work is done. The user goes through them in
// Settings, or has the ones a rule is about removed by themselves. What goes by
// itself is only ever a folder: the branch stays, and anything that is nowhere
// else keeps the whole worktree.

// worktreeSettleTime is how long one is left alone after it was made or last
// touched, whatever the rules say.
const worktreeSettleTime = 24 * time.Hour

// What became of a worktree, and the rules, which go by the same names.
const (
	worktreeMerged    = "merged"
	worktreeUnchanged = "unchanged"
	worktreeInactive  = "inactive"
	worktreeActive    = "active"
)

// WorktreeRow is a linked worktree to keep or remove.
type WorktreeRow struct {
	ProjectID   string `json:"projectId"`
	ProjectName string `json:"projectName"`
	// Root is the project's folder, which it is removed through.
	Root string `json:"root"`
	Path string `json:"path"`
	// Branch is "" for one on no branch.
	Branch string `json:"branch"`
	// LastActive is when a session or git last did something in it.
	LastActive int64 `json:"lastActive"`
	// Sessions is how many are open in it.
	Sessions int `json:"sessions"`
	// State is merged, unchanged, inactive or active.
	State string `json:"state"`
	// Matches are the rules that would remove it now, were they on.
	Matches []string `json:"matches"`
	// Keeps is why it isn't removed by itself, or what removing it loses.
	Keeps []string `json:"keeps"`
}

// projectWorktree is a worktree and the project it is listed under.
type projectWorktree struct {
	project config.ProjectMeta
	tree    git.Worktree
}

// WorktreeReview is every project's worktrees and what is known of each, to
// decide which can go.
func (a *App) WorktreeReview() ([]WorktreeRow, error) {
	if a.store == nil || a.projects == nil {
		return []WorktreeRow{}, nil
	}
	now := time.Now()
	found := a.worktreesToReview()
	rows := make([]WorktreeRow, len(found))
	var reads sync.WaitGroup
	slots := make(chan struct{}, maxWorktreeReads)
	for i, f := range found {
		reads.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			rows[i] = a.worktreeRow(f, now)
		})
	}
	reads.Wait()
	return rows, nil
}

// worktreesToReview lists each once, in the projects' order, though several
// projects may be of one repository.
func (a *App) worktreesToReview() []projectWorktree {
	trees := a.ProjectWorktrees()
	var out []projectWorktree
	seen := map[string]bool{}
	for _, p := range a.projects.List() {
		for _, wt := range trees[p.ID] {
			if at := realPath(wt.Path); !seen[at] {
				seen[at] = true
				out = append(out, projectWorktree{project: p, tree: wt})
			}
		}
	}
	return out
}

func (a *App) worktreeRow(f projectWorktree, now time.Time) WorktreeRow {
	path := f.tree.Path
	row := WorktreeRow{
		ProjectID: f.project.ID, ProjectName: f.project.Name, Root: f.project.Path, Path: path,
		State: worktreeActive, Matches: []string{}, Keeps: []string{},
	}
	if f.tree.Branch != "HEAD" {
		row.Branch = f.tree.Branch
	}
	keep := func(why string) { row.Keeps = append(row.Keeps, why) }

	open := a.sessionsIn(path)
	row.Sessions = len(open)
	switch {
	case slices.ContainsFunc(open, func(s config.SessionMeta) bool { return a.activity.Unfinished(s.ID) }):
		keep("An agent is working")
	case len(open) > 0:
		keep(counted(len(open), "open session"))
	default:
		if why := a.worktreeUse(path); why != "" {
			keep(why)
		}
	}
	if len(a.UnsavedIn([]string{path})) > 0 {
		keep("Unsaved changes")
	}

	state, err := git.ReadWorktreeState(f.tree)
	last := a.lastSessionIn(path)
	if state.LastActive.After(last) {
		last = state.LastActive
	}
	if !last.IsZero() {
		row.LastActive = last.UnixMilli()
	}
	if err != nil {
		keep("Git couldn't read it")
		return row
	}

	if state.Uncommitted {
		keep("Uncommitted changes")
	}
	if state.Doing != "" {
		keep("In the middle of a " + state.Doing)
	}
	if len(state.OwnFiles) > 0 {
		keep(ownFilesNote(state.OwnFiles))
	}
	if state.Loose > 0 {
		keep(counted(state.Loose, "commit") + " on no branch")
	}
	if state.Nested {
		keep("Another worktree is inside it")
	}
	if state.OnBase {
		keep("Has the default branch")
	}
	if f.tree.Locked {
		keep("Locked")
	}
	if why, stuck := a.worktreesStuck.Load(path); stuck {
		keep(why.(string))
	}
	safe := len(row.Keeps) == 0 && !last.IsZero() && now.Sub(last) > worktreeSettleTime

	days := cmp.Or(config.WorktreeCleanupRules(a.store.Get()).InactiveDays, config.DefaultWorktreeInactiveDays)
	idle := now.Sub(last) > time.Duration(days)*24*time.Hour
	switch {
	case state.Merged:
		row.State = worktreeMerged
	case state.Unchanged:
		row.State = worktreeUnchanged
	default:
		if idle {
			row.State = worktreeInactive
		}
		// Only in the way of the rule that can't tell where the work went. Those on
		// no branch were said already.
		if state.Unpushed > 0 && state.Loose == 0 {
			keep(counted(state.Unpushed, "commit") + " not pushed")
		}
	}
	match := func(rule string, holds bool) {
		if safe && holds {
			row.Matches = append(row.Matches, rule)
		}
	}
	match(worktreeMerged, state.Merged)
	match(worktreeUnchanged, state.Unchanged)
	match(worktreeInactive, idle && state.Unpushed == 0)
	return row
}

// worktreeUse is what a worktree is in use for when no session is open in it.
func (a *App) worktreeUse(path string) string {
	here := realPath(path)
	for folder := range a.worktreesInUse() {
		if folder == "" || !sessionContainsPath(here, realPath(folder)) {
			continue
		}
		if slices.ContainsFunc(a.store.Get().Projects, func(p config.ProjectMeta) bool { return p.Path == folder }) {
			return "Is a project of its own"
		}
		return "A bot or orchestrator uses it"
	}
	return ""
}

// lastSessionIn is when a session in a worktree was last active, archived ones
// included.
func (a *App) lastSessionIn(path string) time.Time {
	here, last := realPath(path), int64(0)
	for _, s := range a.store.Get().Sessions {
		if s.LastActiveAt > last && s.Cwd != "" && sessionContainsPath(here, realPath(s.Cwd)) {
			last = s.LastActiveAt
		}
	}
	if last == 0 {
		return time.Time{}
	}
	return time.UnixMilli(last)
}

func ownFilesNote(files []string) string {
	if len(files) == 1 {
		return "Has its own " + filepath.Base(files[0])
	}
	return fmt.Sprintf("Has its own %s and %d more", filepath.Base(files[0]), len(files)-1)
}

func counted(n int, what string) string {
	if n == 1 {
		return "1 " + what
	}
	return fmt.Sprintf("%d %ss", n, what)
}

// SaveWorktreeCleanup picks which worktrees are removed by themselves.
func (a *App) SaveWorktreeCleanup(rules config.WorktreeCleanup) error {
	rules.InactiveDays = config.ClampWorktreeInactiveDays(rules.InactiveDays)
	return a.updateSetting(func(cfg *config.AppConfig) {
		cfg.WorktreeCleanup = nil
		if rules != (config.WorktreeCleanup{}) {
			cfg.WorktreeCleanup = &rules
		}
	})
}

// sweepWorktrees removes what the rules that are on are about.
func (a *App) sweepWorktrees(now time.Time) {
	if a.store == nil || a.projects == nil || config.WorktreeCleanupRules(a.store.Get()) == (config.WorktreeCleanup{}) {
		return
	}
	var removed []config.RemovedWorktree
	for _, f := range a.worktreesToReview() {
		if a.shuttingDown {
			break
		}
		if !a.worktreeMayGo(f, now) {
			continue
		}
		// Looked at again: a good deal may have happened since it was listed, and
		// the ones before it took a while.
		f, ok := a.worktreeNow(f)
		if !ok || !a.worktreeMayGo(f, now) {
			continue
		}
		res := a.RemoveWorktree(f.project.Path, f.tree.Path, WorktreeRemoveChoice{})
		switch {
		case res.OK:
			gone := config.RemovedWorktree{Project: f.project.Name, Branch: f.tree.Branch}
			if gone.Branch == "HEAD" {
				gone.Branch = filepath.Base(f.tree.Path)
			}
			removed = append(removed, gone)
		case res.CleanupFailed:
			// Or every sweep would run the script again.
			a.worktreesStuck.Store(f.tree.Path, "Its cleanup script failed")
		case !res.Dirty:
			a.worktreesStuck.Store(f.tree.Path, "Git wouldn't remove it")
		}
	}
	if len(removed) == 0 {
		return
	}
	_ = a.updateSetting(func(cfg *config.AppConfig) {
		cfg.WorktreeCleanupLast = &config.WorktreeCleanupRun{At: now.UnixMilli(), Removed: removed}
	})
	a.emit("sessions:changed")
}

// worktreeMayGo reports whether a rule that is on is about the worktree, and
// nothing keeps it.
func (a *App) worktreeMayGo(f projectWorktree, now time.Time) bool {
	rules := config.WorktreeCleanupRules(a.store.Get())
	on := map[string]bool{worktreeMerged: rules.Merged, worktreeUnchanged: rules.Unchanged, worktreeInactive: rules.InactiveDays > 0}
	return slices.ContainsFunc(a.worktreeRow(f, now).Matches, func(rule string) bool { return on[rule] })
}

// worktreeNow is the worktree as git lists it at this moment.
func (a *App) worktreeNow(f projectWorktree) (projectWorktree, bool) {
	trees := a.ListGitWorktrees(f.project.Path)
	i := slices.IndexFunc(trees, func(t git.Worktree) bool { return t.Path == f.tree.Path && !t.Main && !t.Prunable })
	if i < 0 {
		return f, false
	}
	f.tree = trees[i]
	return f, true
}

// worktreeSettings are the rules as an agent reads and changes them.
func (a *App) worktreeSettings() []control.Setting {
	rules := func() config.WorktreeCleanup { return config.WorktreeCleanupRules(a.store.Get()) }
	save := func(edit func(*config.WorktreeCleanup)) error {
		next := rules()
		edit(&next)
		return a.SaveWorktreeCleanup(next)
	}
	const kept = " Branches are kept, and so is any with work or files found nowhere else."
	return []control.Setting{
		switchSetting("worktrees.removeMerged", "Remove merged worktrees", "Remove worktrees by themselves once their work is in the default branch."+kept,
			func() bool { return rules().Merged },
			func(on bool) error { return save(func(r *config.WorktreeCleanup) { r.Merged = on }) }),
		switchSetting("worktrees.removeUnchanged", "Remove unchanged worktrees", "Remove worktrees by themselves that nothing was ever committed in."+kept,
			func() bool { return rules().Unchanged },
			func(on bool) error { return save(func(r *config.WorktreeCleanup) { r.Unchanged = on }) }),
		numberSetting("worktrees.removeInactiveDays", "Remove unused worktrees", "Remove worktrees by themselves after this many days without use, when all in them is pushed; 0 never does."+kept,
			0, config.MaxWorktreeInactiveDays,
			func() int { return rules().InactiveDays },
			func(days int) error { return save(func(r *config.WorktreeCleanup) { r.InactiveDays = days }) }),
	}
}
