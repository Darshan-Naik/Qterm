package main

import (
	"context"
	"errors"
	"regexp"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/ansitext"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/notify"
	"qterm/internal/procs"
)

// What every session's agent is doing. The answer lives in a.activity (see
// internal/activity); this file feeds it and passes its news on. Anything that
// wants to know asks there, never the pty, the chat engine or the window.

const (
	eventSessionActivity = "session:activity"
	// trayRefreshDelay folds a burst of changes into one rebuilt menu.
	trayRefreshDelay = 120 * time.Millisecond
)

// newActivity builds the tracker over this app's terminals and chats.
func (a *App) newActivity() *activity.Tracker {
	t := activity.New(activity.Sources{
		TerminalUp: func(id string) bool {
			if a.pty == nil {
				return false
			}
			_, ok := a.pty.Get(id)
			return ok
		},
		Draft: func(id string) bool { return a.pty != nil && a.pty.HasDraft(id) },
		Chat:  a.chatActivity,
		Processes: activity.Processes{
			List: procs.List,
			Root: func(id string) (int, bool) {
				if a.pty == nil {
					return 0, false
				}
				return a.pty.ShellPID(id)
			},
		},
	})
	t.Subscribe(a.onActivityChange)
	return t
}

// chatActivity is what the chat engine says about a session whose agent runs
// behind a chat connection.
func (a *App) chatActivity(sessionID string) (activity.Chat, bool) {
	if a.chat == nil || !a.chatRouted(sessionID) {
		return activity.Chat{}, false
	}
	c, _ := a.chat.Activity(sessionID)
	return activity.Chat{
		Working: c.Working, Approvals: c.Approvals, Agents: c.Agents, Commands: c.Commands,
		Queued: c.Queued, Tool: c.Tool, Doing: core.ToolDoing(c.Tool),
	}, true
}

// noteChatEvent has the tracker look again at a chat that moved. Turns come
// through onChatTurn, which knows how they ended; streamed text changes
// nothing here.
func (a *App) noteChatEvent(ev chat.Event) {
	switch {
	case ev.Type == "state", ev.Type == "meta", ev.Type == "cleared", ev.Type == "item" && ev.Item != nil && ev.Item.Kind == "tool":
		a.activity.Touch(ev.SessionID)
	}
}

// noteAgentEvent takes what a hook said about its agent's state.
func (a *App) noteAgentEvent(intent agentcli.Intent) {
	if intent.Event == nil || intent.SessionID == "" {
		return
	}
	ev := *intent.Event
	if ev.IsWork() {
		a.noteAgentActivity(intent.SessionID)
	}
	if ev.Kind == activity.TurnEnd || ev.Kind == activity.TurnReminder {
		ev.Quiet = a.quietTurn(intent.SessionID)
	}
	unread := a.activity.State(intent.SessionID).Unread
	a.activity.Apply(intent.SessionID, ev)
	if ev.Kind == activity.TurnReminder && !ev.Quiet && unread && a.activity.State(intent.SessionID).Unread {
		a.remindUnread(intent.SessionID)
	}
}

// remindUnread says once more, without a sound, that a turn ended which nobody
// has looked at. It takes the place of what was said when it did. A bot's
// reply was the news itself, and isn't said twice.
func (a *App) remindUnread(sessionID string) {
	if _, isBot := a.botForOwnSession(sessionID); isBot {
		return
	}
	a.notifyNews(sessionNews{
		kind: notify.KindTaskComplete, sessionID: sessionID, suffix: "finished, unread",
		body: "The agent finished its turn a while ago and is waiting for you to look.", silent: true,
	})
}

// onActivityChange passes a session's new state to everything that shows or
// acts on it.
func (a *App) onActivityChange(c activity.Change) {
	if a.shuttingDown {
		return
	}
	a.emit(eventSessionActivity, c.After)
	a.announceActivity(c)
	if c.Before.NeedsUser() != c.After.NeedsUser() {
		// Looked at again: by the time this is passed on it may be asking anew.
		if !c.After.NeedsUser() && !a.activity.State(c.After.SessionID).NeedsUser() {
			a.clearApprovalBanner(c.After.SessionID)
		}
		a.refreshBadge()
	}
	if c.Before.Busy() && !c.After.Busy() {
		a.usageAfterTurn(c.After.SessionID)
	}
	if c.Before.Background() && !c.After.Background() {
		a.taskMaybeOver(c.After.SessionID)
	}
	if c.Before.Busy() != c.After.Busy() || c.Before.Blocked != c.After.Blocked {
		a.botRunMoved(c.After.SessionID, c.After.Blocked)
	}
	if c.Before.Blocked != c.After.Blocked {
		a.noteBlockedChange(c.After.SessionID, c.After.Blocked)
	}
	if c.Before.AtWork() != c.After.AtWork() {
		a.syncKeepAwake()
	}
	a.emitAppextSessionStatus(c)
	if c.Before.Bucket() != c.After.Bucket() {
		a.emitActivityChanged()
		a.scheduleTrayRefresh()
	}
}

// noteBlockedChange passes on that a session's agent stopped on the user, or
// is back at work, to what waits on it: a bot's job, a scheduled run and the
// bots following it.
func (a *App) noteBlockedChange(sessionID string, blocked bool) {
	state := a.activity.State(sessionID)
	switch {
	case blocked:
		a.botTurn(sessionID, bots.TurnWaiting)
	case state.Working:
		a.botTurn(sessionID, bots.TurnWorking)
	}
	a.workerWaiting(sessionID, blocked)
	if a.schedules != nil {
		a.schedules.NoteWaiting(sessionID, blocked)
	}
	if blocked {
		go a.reportToFollowers(sessionID, bots.FollowNeedsInput, state.Notice)
	}
}

// announceActivity tells the user what a change is news of. A chat's approval
// is announced with its own details, which can answer it (see approvalAdded).
func (a *App) announceActivity(c activity.Change) {
	id := c.After.SessionID
	switch {
	case !c.Before.Blocked && c.After.Blocked && !a.chatRouted(id):
		a.notifyNews(sessionNews{
			kind:      notify.KindNeedsInput,
			sessionID: id,
			suffix:    c.After.Ask.Headline(),
			body:      titleOr(c.After.Notice, "An agent is waiting in this terminal."),
			noReply:   c.After.Ask == activity.AskApproval || c.After.Ask == activity.AskLink,
		})
	case c.Before.Unread || !c.After.Unread:
	case c.After.Failed:
		a.notifyNews(sessionNews{
			kind: notify.KindTaskComplete, sessionID: id, suffix: "stopped",
			body: "The agent hit an error. It may need a retry.", failed: true,
		})
	case a.finishedIn(id, c.Before.Since):
		// The orchestrator's own word that it is done was the news.
	default:
		a.announceTurnEnd(id, a.lastTurnReply(id))
	}
}

// SessionActivity is what every session's agent is doing, for a window that
// just opened. Changes follow as session:activity events.
func (a *App) SessionActivity() []activity.State {
	if list := a.activity.Snapshot(); list != nil {
		return list
	}
	return []activity.State{}
}

// SeenSession records that the user looked at a session, so its finished turn
// is no longer news.
func (a *App) SeenSession(id string) {
	a.activity.Seen(id)
}

// AckSessionAttention records that the user answered in that pane, which
// settles whatever asked for them there.
func (a *App) AckSessionAttention(id string) {
	if id == "" {
		return
	}
	a.activity.Typed(id)
	a.seenSessionNotifications(id)
}

// noteStopKey watches the user's own typing for the keys that stop a turn, for
// an agent that sends no event when stopped that way. One that carried on (the key only
// closed a menu) counts as working again at its next one.
func (a *App) noteStopKey(sessionID string, data []byte) {
	if len(data) != 1 || (data[0] != 0x1b && data[0] != 0x03) {
		return
	}
	if !a.activity.State(sessionID).Busy() || agentcli.ReportsStops(a.sessionAgentInTerminal(sessionID)) {
		return
	}
	a.noteInterrupted(sessionID)
}

// sessionAgentInTerminal is the agent its hooks last named there, which the
// user may have started by hand, else the one the session was made for.
func (a *App) sessionAgentInTerminal(sessionID string) string {
	if cli := a.sessionAgentCLI(sessionID); cli != "" {
		return cli
	}
	return a.sessionAdapter(sessionID)
}

// noteInterrupted: a turn running in a terminal was stopped.
func (a *App) noteInterrupted(sessionID string) {
	if !a.activity.State(sessionID).Busy() || a.chatRouted(sessionID) {
		return
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Interrupted})
	if a.chat != nil {
		a.chat.AgentGone(sessionID)
	}
	// Nothing else will say this turn is over, and a scheduled run waits on it.
	a.recordTurnEnd(sessionID, turnEnd{at: time.Now()})
}

// noteCommandFinished: the shell is back at its prompt, so an agent that ran
// there is gone, however it went.
func (a *App) noteCommandFinished(sessionID string) {
	if !a.activity.State(sessionID).AgentUp || a.chatRouted(sessionID) {
		return
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.SessionEnd})
}

// agentStartWait is how long a new terminal agent gets to come up, and
// quietAgentWait how long one that never says it is up is given instead.
const (
	agentStartWait = 20 * time.Second
	quietAgentWait = 2500 * time.Millisecond

	// promptConfirmWait is how long a typed prompt gets to start a turn before
	// Return is pressed again, promptPresses times at most.
	promptConfirmWait = 2500 * time.Millisecond
	promptPresses     = 3
	// trustWait is how long a prompt is kept for the user to answer an agent's
	// question about the folder first.
	trustWait     = 15 * time.Minute
	trustLookBack = 6000
)

// submitPromptWhenUp delivers a prompt to an agent that may still be starting.
// A terminal CLI needs a moment, and its first event is the only sure sign it
// is up; a chat starts on send.
func (a *App) submitPromptWhenUp(sessionID, prompt string) error {
	if a.isChatView(sessionID) {
		return a.submitPrompt(sessionID, prompt)
	}
	reports, wait := a.agentReports(sessionID), quietAgentWait
	if reports {
		wait = agentStartWait
	}
	ctx, cancel := context.WithTimeout(context.Background(), wait)
	a.activity.Wait(ctx, sessionID, hasReported)
	cancel()
	if reports && !a.waitPastTrust(sessionID) {
		return errors.New("The agent is still asking whether this folder can be trusted.")
	}
	if err := a.submitPrompt(sessionID, prompt); err != nil {
		return err
	}
	if reports {
		a.confirmPrompt(sessionID, promptConfirmWait, func() { _ = a.pty.Write(sessionID, []byte("\r")) })
	}
	return nil
}

func hasReported(s activity.State) bool { return s.LastEventAt > 0 }

// confirmPrompt makes sure a prompt that was typed was also sent. An agent says
// it is up before its input takes keys, and then keeps the text and loses the
// Return. Only one that has reported is pressed again: anything else could be
// asking something, which Return would answer.
func (a *App) confirmPrompt(sessionID string, each time.Duration, press func()) {
	for range promptPresses {
		ctx, cancel := context.WithTimeout(context.Background(), each)
		_, started := a.activity.Wait(ctx, sessionID, activity.State.Busy)
		cancel()
		if started || !hasReported(a.activity.State(sessionID)) {
			return
		}
		press()
	}
}

// trustQuestion is an agent asking, before it starts, whether a folder new to
// it may be worked in.
var trustQuestion = regexp.MustCompile(`(?i)\btrust\b[^\n]{0,60}\b(?:folder|files|directory|workspace)\b`)

// waitPastTrust leaves that question to the user, and reports whether the
// agent came up. A prompt typed at it would pick an answer for them.
func (a *App) waitPastTrust(sessionID string) bool {
	if a.scrollback == nil || hasReported(a.activity.State(sessionID)) {
		return true
	}
	shown, _ := a.scrollback.Snapshot(sessionID)
	if !trustQuestion.MatchString(ansitext.Plain(shown[max(0, len(shown)-trustLookBack):])) {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), trustWait)
	defer cancel()
	_, up := a.activity.Wait(ctx, sessionID, hasReported)
	return up
}

// agentReports is whether the session's agent has the hooks that say what it does.
func (a *App) agentReports(sessionID string) bool {
	ad, ok := agentcli.Find(a.sessionAdapter(sessionID))
	return ok && ad.RelayPath() != "" && ad.Installed()
}

// SendFirstPrompt sends a session the user just started its first message,
// once its agent can take it.
func (a *App) SendFirstPrompt(sessionID, prompt string) error {
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.submitPromptWhenUp(sessionID, prompt)
}

// trayTimer coalesces tray rebuilds.
type trayTimer struct {
	mu    sync.Mutex
	timer *time.Timer
}

func (a *App) scheduleTrayRefresh() {
	if a.tray == nil {
		return
	}
	a.trayLater.mu.Lock()
	defer a.trayLater.mu.Unlock()
	if a.trayLater.timer != nil {
		return
	}
	a.trayLater.timer = time.AfterFunc(trayRefreshDelay, func() {
		a.trayLater.mu.Lock()
		a.trayLater.timer = nil
		a.trayLater.mu.Unlock()
		if !a.shuttingDown {
			a.refreshTrayMenu()
		}
	})
}
