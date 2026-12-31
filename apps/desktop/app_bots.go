package main

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/project"
	"qterm/internal/schedules"
	"qterm/internal/sessionlaunch"

	"github.com/google/uuid"
)

// A bot's standing record: making one, changing who it is, its face, and
// taking it away. Its jobs are in app_bot_jobs.go, what reaches it from others
// in app_bot_mail.go.
//
// A bot and its workers run in the chat view, never a terminal. That is what
// makes a worker read-only for the user: its input is a message the app sends,
// not keystrokes, so there is nothing to type into.

const defaultBotColor = "#5B8DEF"

// ListBots returns every bot.
func (a *App) ListBots() []config.BotMeta {
	if a.store == nil {
		return []config.BotMeta{}
	}
	if out := a.store.Get().Bots; out != nil {
		return out
	}
	return []config.BotMeta{}
}

func shortBotID() string { return uuid.NewString()[:8] }

// updateBotMeta edits one bot in place and returns it as it now is.
func (a *App) updateBotMeta(botID string, edit func(b *config.BotMeta)) (config.BotMeta, error) {
	var out config.BotMeta
	found := false
	if a.store != nil {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			for i := range cfg.Bots {
				if cfg.Bots[i].ID == botID {
					edit(&cfg.Bots[i])
					out, found = cfg.Bots[i], true
					return
				}
			}
		})
	}
	if !found {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	return out, nil
}

// CreateBot registers a bot and opens its chat session in Home.
func (a *App) CreateBot(input bots.Input) (config.BotMeta, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return config.BotMeta{}, fmt.Errorf("a bot needs a name")
	}
	adapter, err := a.crewAdapter(input.AdapterID)
	if err != nil {
		return config.BotMeta{}, err
	}
	color := strings.TrimSpace(input.Color)
	if color == "" {
		if n := len(project.ProjectColors); n > 0 {
			color = project.ProjectColors[len(a.ListBots())%n]
		} else {
			color = defaultBotColor
		}
	}
	showBubble := input.ShowBubble == nil || *input.ShowBubble
	bot := config.BotMeta{
		ID: shortBotID(), Name: name, Purpose: strings.TrimSpace(input.Purpose),
		Soul: strings.TrimSpace(input.Soul), AdapterID: adapter,
		Icon: strings.TrimSpace(input.Icon), Color: color,
		ShowBubble: &showBubble, CreatedAt: time.Now(),
	}
	sess, err := a.openBotSession(bot)
	if err != nil {
		return config.BotMeta{}, err
	}
	bot.SessionID = sess.ID
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = append(cfg.Bots, bot)
	})
	a.warmChat(sess.ID)
	a.emit("bots:changed")
	if showBubble {
		a.revealBotBubble(bot.ID)
	}
	return bot, nil
}

func (a *App) openBotSession(bot config.BotMeta) (SessionDTO, error) {
	return a.createAgentSession(sessionlaunch.Spec{
		ProjectID: project.HomeID,
		Name:      bot.Name,
		AdapterID: bot.AdapterID,
		View:      sessionlaunch.ViewChat,
		BotID:     bot.ID,
	})
}

// UpdateBot changes a bot's standing fields. Who it is lives in its agent's
// instructions, which are only read at start: when that changes its chat is
// closed, and the next message starts it under the new ones, conversation kept.
func (a *App) UpdateBot(botID string, input bots.Input) (config.BotMeta, error) {
	botID = strings.TrimSpace(botID)
	before, ok := a.botByID(botID)
	if !ok {
		return config.BotMeta{}, fmt.Errorf("bot not found")
	}
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return config.BotMeta{}, fmt.Errorf("a bot needs a name")
	}
	adapter := strings.TrimSpace(input.AdapterID)
	if adapter == "" {
		adapter = before.AdapterID
	}
	if adapter != before.AdapterID {
		if _, err := a.crewAdapter(adapter); err != nil {
			return config.BotMeta{}, err
		}
	}
	updated, err := a.updateBotMeta(botID, func(b *config.BotMeta) {
		b.Name = name
		b.Purpose = strings.TrimSpace(input.Purpose)
		if !input.KeepSoul {
			b.Soul = strings.TrimSpace(input.Soul)
		}
		b.AdapterID = adapter
		if color := strings.TrimSpace(input.Color); color != "" {
			b.Color = color
		}
		if icon := strings.TrimSpace(input.Icon); icon != "" {
			b.Icon = icon
		}
		if input.ShowBubble != nil {
			b.ShowBubble = input.ShowBubble
		}
	})
	if err != nil {
		return config.BotMeta{}, err
	}
	a.applyBotIdentity(before, updated)
	if input.ShowBubble != nil {
		a.setBotPutAway(botID, false)
		if *input.ShowBubble {
			a.revealBotBubble(botID)
		} else {
			a.hideOverlaysForBot(botID)
		}
	}
	a.emit("bots:changed")
	a.emit("sessions:changed")
	a.emit("bot-overlay:changed", botID)
	return updated, nil
}

// SaveBotSoul saves a soul edited from was. Refused, like a file changed on disk,
// when an agent wrote another meanwhile.
func (a *App) SaveBotSoul(botID, soul, was string) fsx.WriteResult {
	before, ok := a.botByID(botID)
	if !ok {
		return fsx.WriteResult{Error: "That bot no longer exists."}
	}
	soul = strings.TrimSpace(soul)
	changed := false
	updated, err := a.updateBotMeta(botID, func(b *config.BotMeta) {
		if changed = b.Soul != was && b.Soul != soul; !changed {
			b.Soul = soul
		}
	})
	if err != nil {
		return fsx.WriteResult{Error: err.Error()}
	}
	if changed {
		return fsx.WriteResult{Reason: fsx.ReasonChanged, Error: "The soul was changed meanwhile."}
	}
	a.applyBotIdentity(before, updated)
	a.emit("bots:changed")
	return fsx.WriteResult{OK: true, Version: soul}
}

// applyBotIdentity carries a changed bot over to its session.
func (a *App) applyBotIdentity(before, after config.BotMeta) {
	if after.SessionID == "" {
		return
	}
	if before.Name != after.Name {
		a.nameBotSession(after.SessionID, after.Name)
	}
	if before.AdapterID != after.AdapterID {
		// Another agent can't continue this one's conversation: it starts its
		// own, with a hand-off of this one.
		if _, err := a.moveChatToAgent(after.SessionID, agentMove{adapterID: after.AdapterID, owned: true}); err != nil {
			println("bot agent change:", err.Error())
		}
		return
	}
	if before.Name != after.Name || before.Purpose != after.Purpose || before.Soul != after.Soul {
		a.restartBotChat(after)
	}
}

// restartBotChat closes a bot's chat so the next message starts it afresh. One
// under way is ended with its turn: what the user wants now is the new bot.
func (a *App) restartBotChat(bot config.BotMeta) {
	a.closeACP(bot.SessionID)
	if a.chat != nil {
		a.chat.SetWorking(bot.SessionID, false)
	}
	a.mailroom().Schedule(bot.ID)
}

func (a *App) nameBotSession(sessionID, name string) {
	if a.pty != nil {
		_ = a.renameSession(sessionID, name, renameUser)
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].Name = name
				cfg.Sessions[i].NameLocked = true
				return
			}
		}
	})
}

// DeleteBot removes a bot with its jobs, archived ones too, its workers'
// sessions and its schedules. What it ran in projects becomes the user's. Its folder (and memory) stays on disk: deleting a
// bot by accident should not also lose what it had learned.
func (a *App) DeleteBot(botID string) error {
	botID = strings.TrimSpace(botID)
	if botID == "" || a.store == nil {
		return fmt.Errorf("bot not found")
	}
	var bot config.BotMeta
	var workers []string
	var err error
	_ = a.store.Update(func(cfg *config.AppConfig) {
		bot, workers, err = bots.RemoveBot(cfg, botID)
	})
	if err != nil {
		return err
	}
	a.mailroom().Forget(botID)
	a.budgets().Follow(bot.SessionID, bots.TurnIdle)
	a.clearBotAlert(bot.SessionID)
	a.deleteBotSchedules(bot.SessionID)
	for _, sid := range append(workers, bot.SessionID) {
		if sid != "" {
			a.removeSessionMeta(sid)
			a.stopSession(sid)
		}
	}
	// Its jobs went with it, so the worktrees it made are free to go too.
	if len(bot.WorktreeIDs) > 0 {
		go a.sweepWorktreePaths(bot.WorktreeIDs)
	}
	a.hideOverlaysForBot(botID)
	a.emit("bots:changed")
	a.emit("sessions:changed")
	a.emit("orchestrators:changed")
	a.emit("bot-overlay:changed", botID)
	return nil
}

// deleteBotSchedules drops the schedules that run in a bot's conversation.
func (a *App) deleteBotSchedules(sessionID string) {
	if a.schedules == nil || sessionID == "" {
		return
	}
	for _, sched := range a.schedules.List() {
		if sched.SessionID == sessionID && sched.SessionMode == schedules.SessionSame {
			_ = a.schedules.Delete(sched.ID)
		}
	}
}

// startBots puts right what the last run left behind, once sessions are back:
// jobs cut short, a bot whose session went missing, and worktrees whose job was
// put away too soon after they were made to go with it.
func (a *App) startBots() {
	if a.store == nil {
		return
	}
	changed := false
	_ = a.store.Update(func(cfg *config.AppConfig) { changed = bots.SettleAtLaunch(cfg, time.Now()) })
	for _, b := range a.ListBots() {
		if meta, ok := a.sessionMeta(b.SessionID); !ok || meta.Archived {
			if sess, err := a.openBotSession(b); err == nil {
				_, _ = a.updateBotMeta(b.ID, func(m *config.BotMeta) { m.SessionID = sess.ID })
				changed = true
			}
		}
		go a.tidyBotJobs(b.ID)
	}
	if changed {
		a.emit("bots:changed")
	}
}

// SetBotExpression puts a temporary mood on a bot's face.
// durationMs <= 0 clears the expression. Unknown moods are rejected.
func (a *App) SetBotExpression(botID, mood string, durationMs int64) (config.BotMeta, error) {
	botID = strings.TrimSpace(botID)
	mood = strings.ToLower(strings.TrimSpace(mood))
	if durationMs > 0 && mood != "" && !bots.ValidMood(mood) {
		return config.BotMeta{}, fmt.Errorf("unknown mood")
	}
	updated, err := a.updateBotMeta(botID, func(b *config.BotMeta) {
		b.Expression = nil
		if durationMs > 0 && mood != "" {
			b.Expression = &config.BotExpression{Mood: mood, Until: time.Now().UnixMilli() + durationMs}
		}
	})
	if err != nil {
		return config.BotMeta{}, err
	}
	a.emit("bots:changed")
	a.emit("bot-overlay:changed", botID)
	return updated, nil
}

// noteBotPrompt: something was just asked of the bot this session belongs to, if
// any. A mood belongs to the exchange it was put on in, so it goes.
func (a *App) noteBotPrompt(sessionID string) {
	if a == nil || a.store == nil {
		return
	}
	bot, ok := a.botForOwnSession(strings.TrimSpace(sessionID))
	if !ok || bot.Expression == nil {
		return
	}
	_, _ = a.updateBotMeta(bot.ID, func(b *config.BotMeta) { b.Expression = nil })
	a.emit("bots:changed")
	a.emit("bot-overlay:changed", bot.ID)
}

// botFollowers are the bots following a session.
func (a *App) botFollowers(sessionID string) []config.BotMeta {
	var out []config.BotMeta
	for _, b := range a.ListBots() {
		if slices.Contains(b.FollowedSessionIDs, sessionID) {
			out = append(out, b)
		}
	}
	return out
}
