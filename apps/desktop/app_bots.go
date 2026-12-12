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

// CancelBotJob stops a live job and keeps its session readable.
func (a *App) CancelBotJob(jobID string) error {
	jobID = strings.TrimSpace(jobID)
	if jobID == "" {
		return fmt.Errorf("job not found")
	}
	var sessionID string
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
			sessionID = j.SessionID
			j.Status = bots.JobCancelled
			j.EndedAt = time.Now().UnixMilli()
			j.Question = ""
			return
		}
	})
	if !found {
		return fmt.Errorf("job not found")
	}
	if sessionID != "" {
		_ = a.interruptAgent(sessionID)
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
	var sessionID string
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.BotJobs[:0]
		for _, j := range cfg.BotJobs {
			if j.ID != jobID {
				kept = append(kept, j)
				continue
			}
			found = true
			sessionID = j.SessionID
		}
		cfg.BotJobs = kept
	})
	if !found {
		return "", fmt.Errorf("job not found")
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
	return sessionID, nil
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
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
	return nil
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
