package main

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// What reaches a bot without the user typing it: its workers' reports, news of
// the sessions it follows, other bots and sessions. All of it goes through
// tellBot, which holds it until the bot is free; and a bot's turn is watched so
// it hands work over instead of doing it.

const (
	followUpdatesPerHour = 30
	// followReplyMax is how much of a session's last reply a bot is handed
	// with the news of it.
	followReplyMax = 1_500
)

func (a *App) mailroom() *bots.Mailroom {
	a.botMailOnce.Do(func() {
		delay := a.botMailDelay
		if delay == 0 {
			delay = bots.MailDelay
		}
		a.botMail = bots.NewMailroom(delay, a.deliverBotMail, a.batchAtWork)
	})
	return a.botMail
}

// batchAtWork reports whether a job a bot sent out in one turn is still going.
// One stopped on a question isn't: it may stay so for long.
func (a *App) batchAtWork(botID, batch string) bool {
	return slices.ContainsFunc(a.ListBotJobs(), func(j config.BotJobMeta) bool {
		return j.BotID == botID && j.Batch == batch && (j.Status == bots.JobQueued || j.Status == bots.JobRunning)
	})
}

func (a *App) budgets() *bots.Budgets {
	a.botBudgetOnce.Do(func() { a.botBudgets = bots.NewBudgets(nil) })
	return a.botBudgets
}

// tellBot leaves something for a bot, to be handed over when it is free.
func (a *App) tellBot(botID string, mail bots.Mail) {
	a.mailroom().Tell(botID, mail)
}

// botMailPending reports whether a bot has something waiting that a restart
// would lose.
func (a *App) botMailPending() bool { return a.mailroom().Pending() }

// deliverBotMail sends what is waiting into a bot's conversation. False while
// the bot is busy: the end of its turn brings the mail round again.
func (a *App) deliverBotMail(botID, text string) bool {
	bot, ok := a.botByID(botID)
	if !ok || a.chat == nil || a.shuttingDown {
		return true
	}
	// Read before the agent has the message: later, the record would hold this
	// turn as well and its replies would show twice.
	a.loadChatHistory(bot.SessionID)
	return !errors.Is(a.chat.SendIfFree(bot.SessionID, text), chat.ErrBusy)
}

// botTurn follows a bot's own conversation. A turn that ends lets what was
// waiting in, unless the user stopped it: that means "wait for me".
func (a *App) botTurn(sessionID string, state bots.TurnState) {
	bot, ok := a.botForOwnSession(sessionID)
	if !ok {
		return
	}
	a.budgets().Follow(sessionID, state)
	if state == bots.TurnIdle && !a.chat.IsHeld(sessionID) {
		a.mailroom().Schedule(bot.ID)
	}
}

// onChatStep is told as an agent begins a step. A bot past its budget is told
// to hand the rest over. Putting on a mood isn't work.
func (a *App) onChatStep(sessionID, tool string) {
	if _, ok := a.botForOwnSession(sessionID); !ok || bots.ToolName(tool) == bots.ExpressTool {
		return
	}
	if a.budgets().Step(sessionID, tool) {
		a.chat.Nudge(sessionID, bots.HandOverMessage())
	}
}

// botStepGate is what a bot's agent asks before each step it takes itself.
func (a *App) botStepGate(sessionID string) func(tool string) string {
	return func(tool string) string { return a.budgets().Refuse(sessionID, tool) }
}

// sessionPart is what a session is to a bot.
func (a *App) sessionPart(sessionID string) bots.SessionPart {
	owners := a.owners()
	if owners.IsBotSession(sessionID) {
		return bots.PartBot
	}
	if _, kept := owners.Keeper(sessionID); kept {
		return bots.PartKept
	}
	return bots.PartNone
}

// tellBotOfJob frames news of a job for the bot that gave it out.
func (a *App) tellBotOfJob(job config.BotJobMeta, kind bots.JobMessageKind, body string, ended bool) {
	mail := bots.Mail{Text: bots.FormatJobMessage(kind, job.Title, a.projectName(job.ProjectID), job.ID, body)}
	if ended {
		mail.JobID = job.ID
	}
	// What went wrong is told at once.
	if kind == bots.JobMessageDone {
		mail.Batch = job.Batch
	}
	a.tellBot(job.BotID, mail)
}

// reportToFollowers tells each bot following a session what it did. A bot's own
// workers report as jobs instead. Past a number of updates in an hour the
// session is left to the user: a bot that answers every turn with another
// prompt would otherwise go round for ever.
func (a *App) reportToFollowers(sessionID string, kind bots.FollowKind, body string) {
	if a.store == nil || sessionID == "" {
		return
	}
	followers := a.botFollowers(sessionID)
	if len(followers) == 0 {
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || !followable(a.owners(), meta) {
		return
	}
	// A lead stops after every step to wait for its team. That is news only once
	// nobody is left at work.
	if o, leads := a.teamLedBy(sessionID); leads && kind == bots.FollowFinished && !orchestratorEnded(o.Status) && a.teamAtWork(o.ID) {
		return
	}
	if !a.allowFollowUpdate(sessionID, time.Now()) {
		return
	}
	for _, b := range followers {
		a.tellBotOfSession(b, meta, kind, followBody(kind, body))
	}
}

// tellBotOfSession is news of a session, to a bot that follows it.
func (a *App) tellBotOfSession(bot config.BotMeta, meta config.SessionMeta, kind bots.FollowKind, body string) {
	name := meta.Name
	if o, leads := a.teamLedBy(meta.ID); leads {
		name = o.Title
	}
	a.tellBot(bot.ID, bots.Mail{Text: bots.FormatFollowMessage(kind, name, a.projectName(meta.ProjectID), meta.ID, body)})
}

// followBody is what a bot reads of a session it follows.
func followBody(kind bots.FollowKind, body string) string {
	body = strings.TrimSpace(body)
	if kind == bots.FollowNeedsInput {
		text := "It has stopped and is waiting on the user: a question, or an approval. Read it with read_session_output to see what it needs."
		if body != "" {
			text = body + "\n\n" + text
		}
		return text
	}
	if body == "" {
		return "Read what it did with read_session_output."
	}
	if r := []rune(body); len(r) > followReplyMax {
		return string(r[:followReplyMax]) + "\n… (cut short: read the rest with read_session_output)"
	}
	return body
}

// allowFollowUpdate counts a session's updates, at most followUpdatesPerHour.
func (a *App) allowFollowUpdate(sessionID string, now time.Time) bool {
	a.followMu.Lock()
	defer a.followMu.Unlock()
	if a.followSent == nil {
		a.followSent = map[string][]time.Time{}
	}
	recent := withinLastHour(a.followSent[sessionID], now)
	if len(recent) >= followUpdatesPerHour {
		a.followSent[sessionID] = recent
		return false
	}
	a.followSent[sessionID] = append(recent, now)
	return true
}

func withinLastHour(times []time.Time, now time.Time) []time.Time {
	cutoff := now.Add(-time.Hour)
	recent := times[:0]
	for _, t := range times {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	return recent
}

// answerSessionAs sends a bot's answer to a session that asked it something.
func (a *App) answerSessionAs(bot config.BotMeta, target config.SessionMeta, message string) error {
	if !a.isChatView(target.ID) {
		if a.pty == nil {
			return fmt.Errorf("%q is not running, so it cannot be answered.", target.Name)
		}
		if _, live := a.pty.Get(target.ID); !live {
			return fmt.Errorf("%q is not running, so it cannot be answered.", target.Name)
		}
	}
	return a.submitPrompt(target.ID, bots.FormatPeerMessage(bot.Name, bot.ID, message, "session"))
}
