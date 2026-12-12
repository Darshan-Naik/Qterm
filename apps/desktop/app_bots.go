package main

import (
	"fmt"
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
			_ = a.ShowBotBubble(botID)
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
	kept := a.sweepWorktreePaths(ids)
	_ = a.store.Update(func(c *config.AppConfig) {
		for i := range c.Bots {
			if c.Bots[i].ID == botID {
				c.Bots[i].WorktreeIDs = kept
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
	kept := make([]string, 0, len(paths))
	for _, wtPath := range paths {
		wtPath = strings.TrimSpace(wtPath)
		if wtPath == "" {
			continue
		}
		inUse := false
		for _, s := range cfg.Sessions {
			if s.Cwd == wtPath {
				inUse = true
				break
			}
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
		// Never forced: dirty worktrees stay intact for the user.
		res := a.GitRemoveWorktree(rootPath, wtPath, false)
		if !res.OK {
			kept = append(kept, wtPath)
		}
	}
	return kept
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
