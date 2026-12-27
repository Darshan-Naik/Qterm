package orchestrators

import (
	"slices"

	"qterm/internal/config"
)

// Where a member is in the arc of the job it was hired for. Whether its agent
// is mid-turn right now is the session's own status, not this.
const (
	MemberActive    = "active"
	MemberWaiting   = "waiting"
	MemberBlocked   = "blocked"
	MemberDone      = "done"
	MemberDismissed = "dismissed"
)

// Running reports whether an orchestrator's work is still going on.
func Running(status string) bool {
	return status == StatusActive || status == StatusAwaitingApproval || status == StatusPaused
}

// AfterTurn is the state a member moves to when a turn of its agent starts or
// ends. A conclusion stands: a member that reported its result is done though
// it still talks, and a released one stays released. One held at a gate stays
// blocked until the gate is answered.
func AfterTurn(state string, working, failed, atGate bool) string {
	switch {
	case state == MemberDone || state == MemberDismissed || atGate:
		return state
	case failed:
		// Nothing will start it again by itself.
		return MemberBlocked
	case working && state == MemberBlocked:
		return MemberActive
	}
	return state
}

// AtGate reports whether a member waits on an unanswered gate.
func AtGate(gates []config.OrchestratorGateMeta, orchestratorID, sessionID string) bool {
	return slices.ContainsFunc(gates, func(g config.OrchestratorGateMeta) bool {
		return g.OrchestratorID == orchestratorID && g.SessionID == sessionID && g.Decision == ""
	})
}

// Gated reports whether anyone on an orchestrator waits on an unanswered gate.
func Gated(gates []config.OrchestratorGateMeta, orchestratorID string) bool {
	return slices.ContainsFunc(gates, func(g config.OrchestratorGateMeta) bool {
		return g.OrchestratorID == orchestratorID && g.Decision == ""
	})
}

// PauseAtLaunch puts right what the last run of the app left behind: its
// agents went down with it, so an orchestrator that was at work is paused rather than
// shown working with nobody in it. The user picks it up again with resume. A
// orchestrator waiting at a gate still waits: the answer starts its member again.
// Returns the orchestrators it paused.
func PauseAtLaunch(cfg *config.AppConfig) []string {
	var paused []string
	for i := range cfg.Orchestrators {
		if t := &cfg.Orchestrators[i]; t.Status == StatusActive && t.ArchivedAt == 0 {
			t.Status = StatusPaused
			paused = append(paused, t.ID)
		}
	}
	return paused
}
