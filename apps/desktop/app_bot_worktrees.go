package main

import (
	"slices"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/git"
	"qterm/internal/project"
)

// Worktrees a bot made, for what it runs in projects. Left alone they pile up, one
// per branch it ever worked on. So the app remembers which a
// bot made and takes each away once nothing is left in it.

// botWorktreeGrace is how long one is left alone after it was made. A bot makes
// a worktree and then dispatches into it, as two steps: a sweep landing between
// them must not take it away.
const botWorktreeGrace = 10 * time.Minute

// noteBotWorktree records a worktree a bot just made.
func (a *App) noteBotWorktree(botID, path string) {
	a.worktreeMadeAt.Store(path, time.Now())
	_, _ = a.updateBotMeta(botID, func(b *config.BotMeta) {
		if !slices.Contains(b.WorktreeIDs, path) {
			b.WorktreeIDs = append(b.WorktreeIDs, path)
		}
	})
	a.emit("bots:changed")
}

// forgetBotWorktree lets go of one that is gone.
func (a *App) forgetBotWorktree(botID, path string) {
	_, _ = a.updateBotMeta(botID, func(b *config.BotMeta) {
		b.WorktreeIDs = slices.DeleteFunc(slices.Clone(b.WorktreeIDs), func(id string) bool { return id == path })
	})
	a.emit("bots:changed")
}

func (a *App) worktreeFresh(path string) bool {
	v, ok := a.worktreeMadeAt.Load(path)
	return ok && time.Since(v.(time.Time)) < botWorktreeGrace
}

// hiddenWorktrees are the bots' scratch checkouts lists leave out.
func (a *App) hiddenWorktrees() map[string]bool {
	if a.store == nil {
		return nil
	}
	return bots.HiddenWorktrees(a.store.Get(), func(id string) bool { return a.keptBy(id) != "" })
}

// projectOfWorktree is the project a linked worktree belongs to.
func (a *App) projectOfWorktree(path string) (config.ProjectMeta, bool) {
	for _, p := range a.projects.List() {
		if p.ID == project.HomeID || p.Path == "" {
			continue
		}
		for _, wt := range git.ListWorktrees(p.Path) {
			if wt.Path == path && !wt.Main {
				return a.projects.Get(p.ID)
			}
		}
	}
	return config.ProjectMeta{}, false
}

// sweepBotWorktrees removes the worktrees a bot made that nothing uses.
func (a *App) sweepBotWorktrees(botID string) {
	if a.store == nil || a.projects == nil {
		return
	}
	bot, ok := a.botByID(botID)
	if !ok || len(bot.WorktreeIDs) == 0 {
		return
	}
	if _, busy := a.botSweeping.LoadOrStore(botID, true); busy {
		return
	}
	defer a.botSweeping.Delete(botID)
	kept := a.sweepWorktreePaths(bot.WorktreeIDs)
	if len(kept) == len(bot.WorktreeIDs) {
		return
	}
	_, _ = a.updateBotMeta(botID, func(b *config.BotMeta) {
		// Ones noted while the sweep ran stay too.
		added := slices.DeleteFunc(slices.Clone(b.WorktreeIDs), func(id string) bool {
			return slices.Contains(bot.WorktreeIDs, id)
		})
		b.WorktreeIDs = append(kept, added...)
	})
	a.emit("bots:changed")
}

// sweepWorktreePaths removes what it can and returns the ones to try again.
func (a *App) sweepWorktreePaths(paths []string) []string {
	if a.store == nil || a.projects == nil {
		return nil
	}
	kept := make([]string, 0, len(paths))
	for _, path := range paths {
		path = strings.TrimSpace(path)
		if path == "" {
			continue
		}
		if a.worktreeFresh(path) || a.worktreesInUse()[path] {
			kept = append(kept, path)
			continue
		}
		root, ok := a.projectOfWorktree(path)
		if !ok || !isDir(path) {
			// Already gone, by hand or by the bot itself.
			continue
		}
		// Never forced: the refusal on uncommitted work is the safeguard. Such a
		// worktree is the user's to deal with from here on, so it stays and
		// stops being the bot's to clean up. So does one whose cleanup script
		// failed, or every sweep would run it.
		res := a.RemoveWorktree(root.Path, path, WorktreeRemoveChoice{})
		if !res.OK && !res.Dirty && !res.CleanupFailed {
			kept = append(kept, path)
		}
	}
	return kept
}

// worktreesInUse is every folder a live session or a job of any bot is in. Read
// for each worktree: removing one takes a while, and a job may start meanwhile.
func (a *App) worktreesInUse() map[string]bool {
	cfg := a.store.Get()
	used := map[string]bool{}
	for _, s := range cfg.Sessions {
		if !s.Archived {
			used[s.Cwd] = true
		}
	}
	for _, j := range cfg.BotJobs {
		used[j.Cwd] = true
	}
	for _, o := range cfg.Orchestrators {
		if o.ArchivedAt == 0 && o.Cwd != "" {
			used[o.Cwd] = true
		}
	}
	for _, p := range cfg.Projects {
		used[p.Path] = true
	}
	return used
}

// visibleWorktrees leaves the bots' scratch checkouts out of a list.
func visibleWorktrees(trees []git.Worktree, hidden map[string]bool) []git.Worktree {
	if len(hidden) == 0 {
		return trees
	}
	return slices.DeleteFunc(slices.Clone(trees), func(t git.Worktree) bool { return hidden[t.Path] })
}
