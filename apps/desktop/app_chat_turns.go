package main

import (
	"context"
	"errors"
	"time"

	"qterm/internal/activity"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/mdtext"
	"qterm/internal/notify"
)

// What happens when an agent finishes a turn or its session goes: a bot's
// worker reports to its bot, followed sessions tell their bots, and
// anything waiting on the turn (a scheduled run) wakes.

var errSessionClosed = errors.New("The session closed.")

type turnEnd struct {
	at     time.Time
	reply  string
	closed bool
	// stopped: it was interrupted, not finished.
	stopped bool
}

func (a *App) onChatTurn(ev chat.TurnEvent) {
	a.noteAgentActivity(ev.SessionID)
	chatted := a.chatRouted(ev.SessionID)
	if ev.Working {
		if chatted {
			a.activity.Apply(ev.SessionID, activity.Event{Kind: activity.Prompt})
		}
		a.clearBotChatNote(ev.SessionID, "")
		a.clearBotAlert(ev.SessionID)
		a.botTurn(ev.SessionID, bots.TurnWorking)
		a.noteMemberTurn(ev.SessionID, true, false)
		return
	}
	stopped := ev.Interrupted || ev.Gone
	// Asked first: a scheduled run is over once its turn end is on record.
	news := a.turnIsNews(ev.SessionID, ev.Reply)
	// One a usage limit stopped may only be waiting it out, so what waits on
	// the turn hears once that is known.
	limited := ev.Failure != nil && ev.Failure.Kind == chat.FailureLimit
	end := turnEnd{at: time.Now(), reply: ev.Reply, stopped: ev.Interrupted}
	if !ev.Gone && !limited {
		a.recordTurnEnd(ev.SessionID, end)
	}
	if chatted {
		// A terminal's agent reports its own turns, through its hooks.
		kind := activity.TurnEnd
		switch {
		case stopped:
			kind = activity.Interrupted
		case ev.Failure != nil:
			kind = activity.TurnFailed
		default:
			a.turnWentThrough(ev)
		}
		a.activity.Apply(ev.SessionID, activity.Event{Kind: kind, Quiet: !news})
	}
	if !ev.Gone {
		a.noteBotReply(ev.SessionID)
	}
	a.botTurn(ev.SessionID, bots.TurnIdle)
	if ev.Gone {
		return
	}
	a.shareSessionName(ev.SessionID)
	a.noteMemberTurn(ev.SessionID, false, ev.Failed != "")
	// Asked now: what the user queued goes out as soon as this returns.
	queued := a.chat != nil && a.chat.HasQueued(ev.SessionID)
	if says := a.botSays(ev.SessionID, ev.Reply); !a.shuttingDown && !stopped && news && says != "" {
		a.wakeBotBubbleForSession(ev.SessionID)
		if !queued {
			a.noteBotTurnEnd(ev.SessionID, says)
		}
	}
	more := queued || a.hasOpenTasks(ev.SessionID)
	a.taskMaybeOver(ev.SessionID)
	go func() {
		if ev.Failure != nil {
			waits := a.turnFailed(ev.SessionID, *ev.Failure, ev.Resumed)
			if limited && !waits {
				a.recordTurnEnd(ev.SessionID, end)
			}
			more = more || waits
		}
		a.finishJobTurn(ev, more)
		// One with more already waiting goes straight on.
		if !more && !stopped {
			a.reportToFollowers(ev.SessionID, bots.FollowFinished, ev.Reply)
		}
	}()
}

// announceTurnEnd tells the user an agent finished. A bot is someone who said
// something, so its words are the news, and one woken by a report often has
// nothing to add.
func (a *App) announceTurnEnd(sessionID, reply string) {
	suffix, body := "finished", summarizeChatReply(reply)
	if _, isBot := a.botForOwnSession(sessionID); isBot {
		line := mdtext.Preview(a.botSays(sessionID, reply), botNoteMaxRunes)
		if line == "" {
			return
		}
		suffix, body = "", line
	}
	a.notifyKind(notify.KindTaskComplete, sessionID, suffix, body)
}

func summarizeChatReply(reply string) string {
	if line := mdtext.Preview(reply, 120); line != "" {
		return line
	}
	return "The agent finished a turn."
}

// sessionEnded fails a worker's live job and wakes anything waiting on it.
func (a *App) sessionEnded(sessionID string) {
	if sessionID == "" {
		return
	}
	a.recordTurnEnd(sessionID, turnEnd{at: time.Now(), closed: true})
	a.endJob(sessionID, bots.JobFailed, "The worker's session was closed before it reported.")
}

func (a *App) recordTurnEnd(sessionID string, end turnEnd) {
	if a.browser != nil {
		a.browser.AgentLeft(sessionID)
	}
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

// lastTurnReply is what the agent said in the session's last turn.
func (a *App) lastTurnReply(sessionID string) string { return a.lastTurn(sessionID).reply }

func (a *App) lastTurn(sessionID string) turnEnd {
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	return a.turnEnds[sessionID]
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
	for {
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
			// Waiting for a usage limit to reset, it is still the same run.
			if meta, ok := a.sessionMeta(sessionID); ok && meta.LimitResume != nil {
				timer.Reset(timeout)
				continue
			}
			removeWaiter()
			return "", errors.New("The run took too long.")
		}
	}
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
