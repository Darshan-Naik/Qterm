package main

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
)

// UpdateBot patches a bot's standing fields (name, purpose, soul, agent).
func (a *App) UpdateBot(botID string, input bots.Input) (config.BotMeta, error) {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return config.BotMeta{}, fmt.Errorf("a bot needs a name")
	}
	var updated config.BotMeta
	if err := checkCrewAdapter(strings.TrimSpace(input.AdapterID)); err != nil {
		return config.BotMeta{}, err
	}
	found := false
	var oldSessionID string
	var renameTo string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			b := &cfg.Bots[i]
			oldSessionID = b.SessionID
			if name != b.Name {
				renameTo = name
			}
			b.Name = name
			b.Purpose = strings.TrimSpace(input.Purpose)
			b.Soul = strings.TrimSpace(input.Soul)
			if id := strings.TrimSpace(input.AdapterID); id != "" {
				b.AdapterID = id
			}
			if color := strings.TrimSpace(input.Color); color != "" {
				b.Color = color
			}
			if input.Icon != "" {
				b.Icon = strings.TrimSpace(input.Icon)
			}
			if input.ShowBubble != nil {
				b.ShowBubble = input.ShowBubble
			}
			updated = *b
			return
		}
	})
	if !found {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	if renameTo != "" && oldSessionID != "" && a.pty != nil {
		_ = a.renameSession(oldSessionID, renameTo, renameUser)
	} else if renameTo != "" && oldSessionID != "" {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			for i := range cfg.Sessions {
				if cfg.Sessions[i].ID == oldSessionID {
					cfg.Sessions[i].Name = renameTo
					cfg.Sessions[i].NameLocked = true
					return
				}
			}
		})
	}
	if input.ShowBubble != nil {
		a.setBotPutAway(botID, false)
		if *input.ShowBubble {
			if !a.mainInFront() {
				_ = a.ShowBotBubble(botID)
			}
		} else {
			a.hideOverlaysForBot(botID)
		}
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
		a.emit("bot-overlay:changed", botID)
	}
	return updated, nil
}

// CancelBotJob stops a live job at the user's request and keeps its session readable.
func (a *App) CancelBotJob(jobID string) error {
	return a.cancelBotJob(jobID, "user")
}

func (a *App) cancelBotJob(jobID, by string) error {
	jobID = strings.TrimSpace(jobID)
	if jobID == "" {
		return fmt.Errorf("job not found")
	}
	var job config.BotJobMeta
	wasLive := false
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.BotJobs {
			j := &cfg.BotJobs[i]
			if j.ID != jobID {
				continue
			}
			found = true
			if !bots.LiveJob(j.Status) {
				return
			}
			wasLive = true
			j.Status = bots.JobCancelled
			j.EndedAt = time.Now().UnixMilli()
			j.Question = ""
			job = *j
			return
		}
	})
	if !found {
		return fmt.Errorf("job not found")
	}
	if job.SessionID != "" {
		_ = a.interruptAgent(job.SessionID)
		a.closeACP(job.SessionID)
	}
	if wasLive && by == "user" {
		a.notifyBotForJob(job, bots.JobMessageCancelledByUser, "The user stopped this job.")
	}
	if a.app != nil {
		a.emit("bots:changed")
	}
	return nil
}

// TakeOverBotJob ends the job lock so the user owns the worker session.
func (a *App) TakeOverBotJob(jobID string) (string, error) {
	jobID = strings.TrimSpace(jobID)
	if jobID == "" {
		return "", fmt.Errorf("job not found")
	}
	var taken config.BotJobMeta
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.BotJobs[:0]
		for _, j := range cfg.BotJobs {
			if j.ID != jobID {
				kept = append(kept, j)
				continue
			}
			found = true
			taken = j
		}
		cfg.BotJobs = kept
	})
	if !found {
		return "", fmt.Errorf("job not found")
	}
	if taken.SessionID != "" {
		// Drop the worker's ACP connection so the next user message starts without worker instructions.
		a.closeACP(taken.SessionID)
	}
	if bots.LiveJob(taken.Status) {
		a.notifyBotForJob(
			taken,
			bots.JobMessageTakenOver,
			"The user took this session over and will finish it themselves. It is no longer your job.",
		)
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
	return taken.SessionID, nil
}

func (a *App) notifyBotForJob(job config.BotJobMeta, kind bots.JobMessageKind, body string) {
	if a.store == nil || job.BotID == "" {
		return
	}
	var botSessionID string
	for _, b := range a.ListBots() {
		if b.ID == job.BotID {
			botSessionID = b.SessionID
			break
		}
	}
	if botSessionID == "" {
		return
	}
	msg := bots.FormatJobMessage(kind, job.Title, a.projectName(job.ProjectID), job.ID, body)
	_ = a.submitPrompt(botSessionID, msg)
}

// StopAllBotJobs cancels every live job for a bot.
func (a *App) StopAllBotJobs(botID string) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	var ids []string
	for _, j := range a.ListBotJobs() {
		if j.BotID == botID && bots.LiveJob(j.Status) {
			ids = append(ids, j.ID)
		}
	}
	for _, id := range ids {
		_ = a.CancelBotJob(id)
	}
	return nil
}

// ClearBotJob removes an ended job and closes its worker session.
func (a *App) ClearBotJob(jobID string) error {
	jobID = strings.TrimSpace(jobID)
	if jobID == "" {
		return fmt.Errorf("job not found")
	}
	var botID string
	var sessionID string
	found := false
	live := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.BotJobs[:0]
		for _, j := range cfg.BotJobs {
			if j.ID != jobID {
				kept = append(kept, j)
				continue
			}
			found = true
			if bots.LiveJob(j.Status) {
				live = true
				kept = append(kept, j)
				continue
			}
			botID = j.BotID
			sessionID = j.SessionID
		}
		cfg.BotJobs = kept
	})
	if !found {
		return fmt.Errorf("job not found")
	}
	if live {
		return fmt.Errorf("stop the job before clearing it")
	}
	if sessionID != "" {
		a.removeSessionMeta(sessionID)
		a.stopSession(sessionID)
	}
	if botID != "" {
		go a.sweepBotWorktrees(botID)
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// sweepBotWorktrees removes worktrees a bot created that no session or job
// still uses. Never forced: git's refusal on uncommitted work is the safeguard.
func (a *App) sweepBotWorktrees(botID string) {
	if a.store == nil || a.projects == nil {
		return
	}
	cfg := a.store.Get()
	var ids []string
	for _, b := range cfg.Bots {
		if b.ID == botID {
			ids = append([]string(nil), b.WorktreeIDs...)
			break
		}
	}
	if len(ids) == 0 {
		return
	}
	if _, busy := a.botSweeping.LoadOrStore(botID, true); busy {
		return
	}
	defer a.botSweeping.Delete(botID)
	kept := a.sweepWorktreePaths(ids)
	swept := map[string]bool{}
	for _, id := range ids {
		swept[id] = true
	}
	_ = a.store.Update(func(c *config.AppConfig) {
		for i := range c.Bots {
			if c.Bots[i].ID == botID {
				// Ones noted while the sweep ran stay too.
				next := append([]string(nil), kept...)
				for _, id := range c.Bots[i].WorktreeIDs {
					if !swept[id] {
						next = append(next, id)
					}
				}
				c.Bots[i].WorktreeIDs = next
				return
			}
		}
	})
}

func (a *App) sweepWorktreePaths(paths []string) []string {
	if a.store == nil || a.projects == nil || len(paths) == 0 {
		return nil
	}
	cfg := a.store.Get()
	projects := a.ListProjects()
	projectPath := map[string]string{}
	for _, p := range projects {
		projectPath[p.ID] = p.Path
	}
	sessionCwd := map[string]string{}
	for _, s := range cfg.Sessions {
		sessionCwd[s.ID] = s.Cwd
	}
	kept := make([]string, 0, len(paths))
	for _, wtPath := range paths {
		wtPath = strings.TrimSpace(wtPath)
		if wtPath == "" {
			continue
		}
		// A bot makes a worktree, then dispatches into it, as two steps: a
		// sweep landing between them must not take it away.
		inUse := a.worktreeFresh(wtPath)
		for _, s := range cfg.Sessions {
			if inUse {
				break
			}
			inUse = s.Cwd == wtPath
		}
		// Any bot's job there, live or kept for reading back.
		for _, j := range cfg.BotJobs {
			if inUse {
				break
			}
			inUse = projectPath[j.ProjectID] == wtPath || (j.SessionID != "" && sessionCwd[j.SessionID] == wtPath)
		}
		if inUse {
			kept = append(kept, wtPath)
			continue
		}
		rootPath := ""
		for _, p := range projects {
			if p.Path == "" {
				continue
			}
			for _, wt := range a.ListGitWorktrees(p.Path) {
				if wt.Path == wtPath && !wt.Main {
					rootPath = p.Path
					break
				}
			}
			if rootPath != "" {
				break
			}
		}
		if rootPath == "" {
			// Worktree already removed manually.
			continue
		}
		// Never forced: git's refusal on uncommitted work is the safeguard.
		// Such a worktree is the user's from here on, so it leaves the bot's
		// list rather than being retried. So is one whose cleanup script
		// failed, or every sweep would run it again.
		res := a.RemoveWorktree(rootPath, wtPath, WorktreeRemoveChoice{})
		if !res.OK && !res.Dirty && !res.CleanupFailed {
			kept = append(kept, wtPath)
		}
	}
	return kept
}

// botWorktreeGrace is how long a worktree a bot just made is left alone.
const botWorktreeGrace = 10 * time.Minute

func (a *App) noteWorktreeMade(path string) {
	a.worktreeMadeAt.Store(path, time.Now())
}

func (a *App) worktreeFresh(path string) bool {
	v, ok := a.worktreeMadeAt.Load(path)
	return ok && time.Since(v.(time.Time)) < botWorktreeGrace
}

// Ended jobs kept per bot, and for how long, for the user to read back.
const (
	botEndedJobsKept   = 20
	botEndedJobMaxAge  = 3 * 24 * time.Hour
	botPruneSweepEvery = time.Hour
)

// pruneBotJobs clears a bot's old ended jobs, closing their sessions: any
// past the number kept, newest first, and any that ended too long ago.
func (a *App) pruneBotJobs(botID string) {
	if a.store == nil || botID == "" {
		return
	}
	ended := []config.BotJobMeta{}
	for _, j := range a.store.Get().BotJobs {
		if j.BotID == botID && !bots.LiveJob(j.Status) {
			ended = append(ended, j)
		}
	}
	endedAt := func(j config.BotJobMeta) int64 {
		if j.EndedAt > 0 {
			return j.EndedAt
		}
		return j.CreatedAt.UnixMilli()
	}
	sort.SliceStable(ended, func(i, k int) bool { return endedAt(ended[i]) > endedAt(ended[k]) })
	staleBefore := time.Now().Add(-botEndedJobMaxAge).UnixMilli()
	gone := map[string]string{}
	for i, j := range ended {
		if i >= botEndedJobsKept || endedAt(j) < staleBefore {
			gone[j.ID] = j.SessionID
		}
	}
	if len(gone) == 0 {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.BotJobs[:0]
		for _, j := range cfg.BotJobs {
			if _, drop := gone[j.ID]; !drop {
				kept = append(kept, j)
			}
		}
		cfg.BotJobs = kept
	})
	for _, sid := range gone {
		if sid != "" {
			a.removeSessionMeta(sid)
			a.stopSession(sid)
		}
	}
	go a.sweepBotWorktrees(botID)
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
}

// startBotPruning clears stale ended jobs now and hourly, so a bot kept for
// good doesn't pile up finished work.
func (a *App) startBotPruning() {
	prune := func() {
		if a.store == nil || a.shuttingDown {
			return
		}
		for _, b := range a.store.Get().Bots {
			a.pruneBotJobs(b.ID)
		}
	}
	go func() {
		prune()
		t := time.NewTicker(botPruneSweepEvery)
		defer t.Stop()
		for range t.C {
			if a.shuttingDown {
				return
			}
			prune()
		}
	}()
}

// BotJobForSession returns the job locking a session, if any.
func (a *App) BotJobForSession(sessionID string) *config.BotJobMeta {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil
	}
	for _, j := range a.ListBotJobs() {
		if j.SessionID == sessionID {
			job := j
			return &job
		}
	}
	return nil
}

// SetBotExpression puts a temporary mood on a bot's face.
// durationMs <= 0 clears the expression. Unknown moods are rejected.
func (a *App) SetBotExpression(botID, mood string, durationMs int64) (config.BotMeta, error) {
	botID = strings.TrimSpace(botID)
	mood = strings.ToLower(strings.TrimSpace(mood))
	if botID == "" {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	if durationMs > 0 && !bots.ValidMood(mood) {
		return config.BotMeta{}, fmt.Errorf("unknown mood")
	}
	var updated config.BotMeta
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			b := &cfg.Bots[i]
			if durationMs <= 0 || mood == "" {
				b.Expression = nil
			} else {
				b.Expression = &config.BotExpression{
					Mood:  mood,
					Until: time.Now().UnixMilli() + durationMs,
				}
			}
			updated = *b
			return
		}
	})
	if !found {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	if a.app != nil {
		a.emit("bots:changed")
	}
	return updated, nil
}

// noteBotPrompt stamps the bot whose own session the user just prompted, so
// its face can doze off after a long quiet spell and wake when asked again.
func (a *App) noteBotPrompt(sessionID string) {
	if a == nil || a.store == nil || strings.TrimSpace(sessionID) == "" {
		return
	}
	botID := ""
	for _, b := range a.store.Get().Bots {
		if b.SessionID == sessionID {
			botID = b.ID
			break
		}
	}
	if botID == "" {
		return
	}
	now := time.Now().UnixMilli()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID == botID {
				cfg.Bots[i].LastPromptAt = now
				return
			}
		}
	})
	a.emit("bots:changed")
	a.emit("bot-overlay:changed", botID)
}
