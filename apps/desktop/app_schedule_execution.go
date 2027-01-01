package main

import (
	"cmp"

	"qterm/internal/chat"
	"qterm/internal/schedules"
)

// What a schedule's runs really run with: the agent, whether they answer in a
// chat, and the mode, model and effort in force there. Every view shows a
// schedule by this, so none says less than what will happen.

// ResolveScheduleExecution is what a schedule set up like this would run with.
func (a *App) ResolveScheduleExecution(target schedules.Target) schedules.Execution {
	return a.scheduleExecution(target)
}

func (a *App) scheduleExecution(t schedules.Target) schedules.Execution {
	var picked schedules.ChatChoices
	if t.Chat != nil {
		picked = *t.Chat
	}
	// A run that goes on in a session keeps to its agent and starts from what its
	// chat is on; any other opens one of its own, on the agent's defaults.
	out := schedules.Execution{AdapterID: t.AdapterID, Chat: true}
	now := chat.Choices{Mode: chat.ModeAsk}
	if t.SessionMode == schedules.SessionSame && t.SessionID != "" {
		if meta, ok := a.sessionMeta(t.SessionID); ok {
			out.AdapterID = sessionAdapterID(meta.AdapterID, meta.AgentCLI)
			out.Chat = a.isChatView(t.SessionID)
			now = a.sessionStartsOn(t.SessionID)
		}
	}
	out.AdapterID = cmp.Or(out.AdapterID, a.defaultAdapterID())
	if out.AdapterID == "" {
		return out
	}
	out.AgentName = agentName(out.AdapterID)
	if !out.Chat {
		return out
	}
	out.Model = cmp.Or(picked.Model, now.Model)
	out.Effort = cmp.Or(picked.Effort, now.Effort)
	out.ModelLabel = a.modelLabel(out.AdapterID, out.Model)
	out.PermissionMode = chat.ModeInForce(cmp.Or(picked.PermissionMode, now.Mode), a.agentModes(out.AdapterID), a.knownModel(out.AdapterID, out.Model))
	return out
}

// sessionStartsOn is what a session's next turn runs with, if nothing is picked
// for it. One not running that works unattended starts in Auto.
func (a *App) sessionStartsOn(sessionID string) chat.Choices {
	if a.chat != nil && a.chatStarted(sessionID) {
		return a.chat.InForce(sessionID)
	}
	now := a.initialChatChoices(sessionID)
	if a.runsUnattended(sessionID) {
		now.Mode = chat.ModeAuto
	}
	return now
}

// unattendedMode is the mode a bot's or a team member's agent starts in: Auto,
// unless a scheduled run of its own under way was set up with another.
func (a *App) unattendedMode(sessionID string) string {
	if s, run, ok := a.scheduleOf(sessionID); ok && run.EndedAt == 0 && s.Chat != nil && s.Chat.PermissionMode != "" {
		return s.Chat.PermissionMode
	}
	return chat.ModeAuto
}

// noteScheduledSession tells the views when what a session is on changes, and
// a schedule's runs go on in it.
func (a *App) noteScheduledSession(sessionID string) {
	if a.schedules == nil || !a.running() || a.shuttingDown {
		return
	}
	for _, s := range a.schedules.List() {
		if s.SessionMode == schedules.SessionSame && s.SessionID == sessionID {
			a.emit("schedules:changed", nil)
			return
		}
	}
}
