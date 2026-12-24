package main

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notify"
)

// What happens when an agent finishes a turn or its session goes: a bot's
// worker reports to its bot, followed sessions tell their bots, and
// anything waiting on the turn (an automation run) wakes.

const followUpdatesPerHour = 30

var errSessionClosed = errors.New("The session closed.")

type turnEnd struct {
	at     time.Time
	reply  string
	closed bool
}

func (a *App) onChatTurn(ev chat.TurnEvent) {
	a.noteAgentActivity(ev.SessionID)
	a.syncKeepAwake()
	if ev.Working {
		if a.status != nil {
			a.status.Observe(ev.SessionID, "start", "thinking")
		}
		if a.chatRouted(ev.SessionID) && a.app != nil {
			a.emit("hook:intent", agentcli.Intent{
				ID:        "chat-turn-" + ev.SessionID,
				HookID:    a.sessionAdapter(ev.SessionID),
				SessionID: ev.SessionID,
				Type:      agentcli.IntentAnimate,
				Payload:   map[string]any{"state": "thinking"},
			})
		}
		a.refreshTrayMenu()
		a.clearBotChatNote(ev.SessionID, "")
		go a.reviveJob(ev.SessionID)
		return
	}
	if a.status != nil {
		a.status.Observe(ev.SessionID, "stop", "task_complete")
	}
	a.recordTurnEnd(ev.SessionID, turnEnd{at: time.Now(), reply: ev.Reply})
	if !a.shuttingDown {
		if a.chatRouted(ev.SessionID) && a.app != nil {
			a.emit("hook:intent", agentcli.Intent{
				ID:        "chat-turn-" + ev.SessionID,
				HookID:    a.sessionAdapter(ev.SessionID),
				SessionID: ev.SessionID,
				Type:      agentcli.IntentAnimate,
				Payload:   map[string]any{"state": "task_complete"},
			})
		}
		// Bot workers report back to their bot; user-visible sessions notify directly.
		if _, _, isWorker := a.jobForSession(ev.SessionID); !isWorker {
			a.announceTurnEnd(ev.SessionID, ev.Reply)
			if strings.TrimSpace(ev.Reply) != "" {
				a.wakeBotBubbleForSession(ev.SessionID)
				a.noteBotTurnEnd(ev.SessionID, ev.Reply)
			}
		}
	}
	a.refreshTrayMenu()
	go func() {
		a.finishJobTurn(ev.SessionID, ev.Reply)
		a.reportToFollowers(ev.SessionID, bots.FollowFinished, ev.Reply)
	}()
}

// announceTurnEnd tells the user an agent finished. A bot is someone who said
// something, so its words are the news, and one woken by a report often has
// nothing to add.
func (a *App) announceTurnEnd(sessionID, reply string) {
	suffix, body := "finished", summarizeChatReply(reply)
	if _, isBot := a.botForOwnSession(sessionID); isBot {
		line := botNoteLine(reply)
		if bots.IsSilentReply(reply) || line == "" {
			return
		}
		suffix, body = "", line
	}
	a.notifyKind(notify.KindTaskComplete, sessionID, suffix, body)
}

func summarizeChatReply(reply string) string {
	line := strings.TrimSpace(reply)
	if line == "" {
		return "The agent finished a turn."
	}
	if idx := strings.IndexByte(line, '\n'); idx >= 0 {
		line = strings.TrimSpace(line[:idx])
	}
	if line == "" {
		return "The agent finished a turn."
	}
	runes := []rune(line)
	if len(runes) > 120 {
		return string(runes[:119]) + "…"
	}
	return line
}

// sessionEnded fails a worker's live job and wakes anything waiting on it.
func (a *App) sessionEnded(sessionID string) {
	if sessionID == "" {
		return
	}
	a.recordTurnEnd(sessionID, turnEnd{at: time.Now(), closed: true})
	a.endJob(sessionID, bots.JobFailed, "The worker's session closed.")
}

func (a *App) recordTurnEnd(sessionID string, end turnEnd) {
	a.turnMu.Lock()
	if a.turnEnds == nil {
		a.turnEnds = map[string]turnEnd{}
		a.turnWaiters = map[string][]chan turnEnd{}
	}
	if end.closed {
		delete(a.turnEnds, sessionID)
	} else {
		a.turnEnds[sessionID] = end
	}
	waiters := a.turnWaiters[sessionID]
	delete(a.turnWaiters, sessionID)
	a.turnMu.Unlock()
	for _, ch := range waiters {
		ch <- end
	}
}

// waitTurnEnd waits for the session's first turn to end after since, and
// returns the agent's reply.
func (a *App) waitTurnEnd(sessionID string, since time.Time, timeout time.Duration) (string, error) {
	return a.waitTurnEndCtx(context.Background(), sessionID, since, timeout)
}

func (a *App) waitTurnEndCtx(ctx context.Context, sessionID string, since time.Time, timeout time.Duration) (string, error) {
	a.turnMu.Lock()
	if a.turnEnds == nil {
		a.turnEnds = map[string]turnEnd{}
		a.turnWaiters = map[string][]chan turnEnd{}
	}
	if end, ok := a.turnEnds[sessionID]; ok && end.at.After(since) {
		a.turnMu.Unlock()
		return end.reply, nil
	}
	ch := make(chan turnEnd, 1)
	a.turnWaiters[sessionID] = append(a.turnWaiters[sessionID], ch)
	a.turnMu.Unlock()

	removeWaiter := func() {
		a.turnMu.Lock()
		kept := a.turnWaiters[sessionID][:0]
		for _, w := range a.turnWaiters[sessionID] {
			if w != ch {
				kept = append(kept, w)
			}
		}
		a.turnWaiters[sessionID] = kept
		a.turnMu.Unlock()
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case end := <-ch:
		if end.closed {
			return "", errSessionClosed
		}
		return end.reply, nil
	case <-ctx.Done():
		removeWaiter()
		return "", ctx.Err()
	case <-timer.C:
		removeWaiter()
		return "", errors.New("The run took too long.")
	}
}

// finishJobTurn ends a worker's running job when its turn ends without an
// explicit job_report or job_ask call, using its last reply as the report.
func (a *App) finishJobTurn(sessionID, reply string) {
	job, _, ok := a.jobForSession(sessionID)
	if !ok || job.Status != bots.JobRunning {
		return
	}
	reply = strings.TrimSpace(reply)
	if reply == "" {
		a.endJob(sessionID, bots.JobFailed, "The worker stopped without a reply.")
		return
	}
	a.endJob(sessionID, bots.JobDone, reply)
}

func (a *App) endJob(sessionID, status, report string) {
	if a.store == nil || sessionID == "" {
		return
	}
	var job config.BotJobMeta
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.BotJobs {
			j := &cfg.BotJobs[i]
			if j.SessionID != sessionID || !bots.LiveJob(j.Status) {
				continue
			}
			j.Status = status
			j.Result = report
			j.Question = ""
			j.EndedAt = time.Now().UnixMilli()
			job = *j
			found = true
			return
		}
	})
	if !found {
		return
	}
	a.emit("bots:changed")
	var bot config.BotMeta
	ok := false
	for _, b := range a.ListBots() {
		if b.ID == job.BotID {
			bot, ok = b, true
			break
		}
	}
	if !ok || bot.SessionID == "" {
		return
	}
	kind := bots.JobMessageDone
	if status == bots.JobFailed {
		kind = bots.JobMessageFailed
	}
	msg := bots.FormatJobMessage(kind, job.Title, a.projectName(job.ProjectID), job.ID, report)
	_ = a.submitPrompt(bot.SessionID, msg)
	go a.pruneBotJobs(job.BotID)
}

// reviveJob puts a finished job back to running when its bot sends the
// worker another pass.
func (a *App) reviveJob(sessionID string) {
	if a.store == nil || sessionID == "" {
		return
	}
	changed := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.BotJobs {
			j := &cfg.BotJobs[i]
			if j.SessionID != sessionID {
				continue
			}
			if j.Status == bots.JobDone || j.Status == bots.JobFailed {
				j.Status = bots.JobRunning
				j.EndedAt = 0
				changed = true
			}
			return
		}
	})
	if changed {
		a.emit("bots:changed")
	}
}

// reportToFollowers tells each bot following the session what it did. Its
// own workers report as jobs instead. Each bot gets at most 30 an hour.
func (a *App) reportToFollowers(sessionID string, kind bots.FollowKind, body string) {
	if a.store == nil || sessionID == "" {
		return
	}
	if _, _, ok := a.jobForSession(sessionID); ok {
		return
	}
	if _, ok := a.botForOwnSession(sessionID); ok {
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return
	}
	for _, b := range a.ListBots() {
		if b.SessionID == "" || !slices.Contains(b.FollowedSessionIDs, sessionID) {
			continue
		}
		if !a.allowFollowUpdate(b.ID, time.Now()) {
			continue
		}
		msg := bots.FormatFollowMessage(kind, meta.Name, a.projectName(meta.ProjectID), sessionID, body)
		go func(botSession, m string) { _ = a.submitPrompt(botSession, m) }(b.SessionID, msg)
	}
}

func (a *App) allowFollowUpdate(botID string, now time.Time) bool {
	a.followMu.Lock()
	defer a.followMu.Unlock()
	if a.followSent == nil {
		a.followSent = map[string][]time.Time{}
	}
	cutoff := now.Add(-time.Hour)
	recent := a.followSent[botID][:0]
	for _, t := range a.followSent[botID] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= followUpdatesPerHour {
		a.followSent[botID] = recent
		return false
	}
	a.followSent[botID] = append(recent, now)
	return true
}

func (a *App) projectName(projectID string) string {
	if a.projects == nil || projectID == "" {
		return ""
	}
	if p, ok := a.projects.Get(projectID); ok {
		return p.Name
	}
	return ""
}
