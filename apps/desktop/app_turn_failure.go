package main

import (
	"time"

	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// How a chat's turn ended, for the rest of the app: what it says about the
// agent, whether the session carries on by itself, and word to whoever is
// responsible for it besides the user looking at it.

// turnFailureHook is told when a turn ends without finishing, and why. waits:
// the session carries on by itself once a usage limit resets. It runs on a
// goroutine of its own, after the wait is on the session.
type turnFailureHook func(sessionID string, f chat.Failure, waits bool)

// onTurnFailure registers a hook. Called while the app starts, before any turn.
func (a *App) onTurnFailure(hook turnFailureHook) {
	a.failureHooks = append(a.failureHooks, hook)
}

// health is what is known to be wrong with each agent.
func (a *App) health() *agentpick.Health {
	a.agentHealthOnce.Do(func() { a.agentHealth = agentpick.NewHealth() })
	return a.agentHealth
}

// turnWentThrough: the agent works, and a limit that had stopped this session
// is gone for the others waiting on it too.
func (a *App) turnWentThrough(ev chat.TurnEvent) {
	meta, _ := a.sessionMeta(ev.SessionID)
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapterID == "" {
		return
	}
	account := a.accountOf(meta)
	a.health().Works(agentpick.Key(adapterID, account))
	if ev.Resumed {
		a.limitLifted(adapterID, account)
	}
}

// turnFailed settles a turn that ended without finishing, and reports whether
// the session carries on by itself. Asking when a limit resets can take a
// while, so never call it from the agent's own callbacks.
func (a *App) turnFailed(sessionID string, f chat.Failure, resumed bool) bool {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || a.shuttingDown {
		return false
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	account := a.accountOf(meta)
	if a.startsOver(meta, f) {
		return true
	}
	waits := false
	if f.Kind == chat.FailureLimit {
		if f.ResetsAt <= time.Now().UnixMilli() {
			f.ResetsAt = a.limitResetAt(adapterID, account)
		}
		// Taken up again, or gone, while that was looked up.
		if !a.chat.SetLimitReset(sessionID, f.ItemID, f.ResetsAt) {
			return false
		}
		if f.ResetsAt > 0 && (resumed || a.resumesByItself(meta)) {
			waits = a.chat.SetAutoContinue(sessionID, f.ItemID, true) == nil
		}
	}
	a.health().Failed(agentpick.Key(adapterID, account), f)
	for _, hook := range a.failureHooks {
		hook(sessionID, f, waits)
	}
	return waits
}

// limitResetAt is when one of an agent's accounts can be used again, for an agent
// that doesn't say so itself; 0 when nobody knows.
func (a *App) limitResetAt(adapterID, account string) int64 {
	if a.askLimitReset != nil {
		return a.askLimitReset(adapterID)
	}
	if !a.ready {
		return 0
	}
	return a.usage().LimitResetAt(adapterID, account)
}

// resumesByItself reports whether a session waits out a usage limit without
// being told to: every one if the user said so, and always one nobody is
// sitting at, which an agent, a bot or a schedule started, or a team's lead.
func (a *App) resumesByItself(meta config.SessionMeta) bool {
	switch meta.CreatedBy {
	case createdByAgent, createdBySchedule, "bot", "orchestrator":
		return true
	}
	if _, _, onTeam := a.orchestratorSeat(meta.ID); onTeam {
		return true
	}
	if _, _, isJob := a.jobForSession(meta.ID); isJob {
		return true
	}
	return a.store.Get().ResumeAfterLimit
}
