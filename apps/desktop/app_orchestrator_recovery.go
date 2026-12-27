package main

import (
	"fmt"
	"slices"
	"strings"

	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
)

// When a member's agent can't go on (its plan is used up, it isn't signed in,
// it hit an error) the team deals with it, not the user.
//
//  1. Another agent the user listed for the role takes over there and then.
//  2. Otherwise the lead is told what happened and what it can do: give the
//     member another agent, or let it wait. A usage limit is waited out either
//     way, so doing nothing also works.
//  3. When it is the lead that can't go on there is nobody above it to tell: it
//     waits its limit out, and its own chat shows the user what it needs.

// memberFailed is the turn-failure hook for teams.
func (a *App) memberFailed(sessionID string, f chat.Failure, waits bool) {
	o, seat, ok := a.orchestratorSeat(sessionID)
	if !ok || seat.State == orchestrators.MemberDismissed || orchestratorEnded(o.Status) || o.Status == orchestrators.StatusPaused {
		return
	}
	adapterID := a.sessionAdapter(sessionID)
	lead, hasLead := leadSeat(a.orchestratorSeats(o.ID))
	happened := a.whatStopped(adapterID, f, waits)

	if f.Kind != chat.FailureOther {
		if next, found := a.takesOver(a.seatRole(seat), adapterID); found && a.reassignMember(o, seat, next, "") == nil {
			if hasLead && !isLeadSeat(seat) {
				a.tellSeat(o.ID, orchestrators.MessageKindNote, &seat, lead,
					fmt.Sprintf("%s\n\n%s has taken my work over, as the user set for this role. Nothing for you to do.", happened, agentName(next.AdapterID)))
			}
			return
		}
	}
	if !waits {
		// Nothing will start it again by itself.
		a.noteMemberTurn(sessionID, false, true)
	}
	if !hasLead || isLeadSeat(seat) {
		a.logOrchestrator(o.ID, orchestrators.MessageKindBlocked, &seat, nil, happened, nil)
		return
	}
	a.tellSeat(o.ID, orchestrators.MessageKindBlocked, &seat, lead,
		fmt.Sprintf("%s\n\nYou can:\n- %s\n\n(Sent by the app for %s, who can't right now.)",
			happened, strings.Join(a.waysOn(seat, adapterID, f, waits), "\n- "), memberLabel(seat)))
}

// whatStopped is a failure in the member's own words, for its lead.
func (a *App) whatStopped(adapterID string, f chat.Failure, waits bool) string {
	agent := agentName(adapterID)
	switch f.Kind {
	case chat.FailureLimit:
		text := fmt.Sprintf("%s can't go on: %s.", agent, titleOr(a.agentProblem(adapterID), "usage limit reached"))
		if waits {
			text += " I carry on by myself then."
		}
		return text
	case chat.FailureSignIn:
		return agent + " isn't signed in, which only the user can fix."
	case chat.FailureNotInstalled:
		return agent + " isn't installed on this machine."
	}
	return "My turn stopped on an error:\n\n" + f.Text
}

// waysOn is what a lead can do about a member that can't go on.
func (a *App) waysOn(seat config.OrchestratorMemberMeta, adapterID string, f chat.Failure, waits bool) []string {
	var out, others []string
	own, agents := a.roleAgents(a.seatRole(seat))
	for _, o := range agentpick.Options(agents, a.health()) {
		listed := len(own) == 0 || slices.ContainsFunc(own, func(p agentpick.Pick) bool { return p.AdapterID == o.Agent })
		if o.Ready && o.Agent != adapterID && listed {
			others = append(others, o.Agent)
		}
	}
	if len(others) > 0 {
		out = append(out, fmt.Sprintf("Give me another agent, keeping what I have done: team_reassign with memberId %q and one of %s.", seat.SessionID, strings.Join(others, ", ")))
	}
	if f.Kind == chat.FailureOther {
		out = append(out, "Have me try again: message me.")
	}
	if waits {
		out = append(out, "Leave me to it, if the work can wait.")
	}
	return append(out, "Release me and split my work among the others.")
}

// reassignMember puts another agent on a member's work, conversation and all.
func (a *App) reassignMember(o config.OrchestratorMeta, seat config.OrchestratorMemberMeta, pick agentpick.Pick, then string) error {
	meta, ok := a.sessionMeta(seat.SessionID)
	if !ok {
		return orchestratorFail("That member's session is gone. Hire someone else for the work.")
	}
	from := agentName(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	// It has the work again, whatever it had come to. Before the new agent
	// starts: one that fails as well has its own say.
	a.setSeatState(o.ID, seat.SessionID, orchestrators.MemberActive)
	// A send that failed is that agent's failure, which comes here by itself.
	if err := shownInChat(a.reassignAgent(meta, pick, then)); err != nil {
		a.setSeatState(o.ID, seat.SessionID, seat.State)
		return err
	}
	a.logOrchestrator(o.ID, orchestrators.MessageKindNote, nil, &seat,
		fmt.Sprintf("%s moved from %s to %s, keeping its conversation.", memberLabel(seat), from, agentName(pick.AdapterID)), nil)
	a.emit("orchestrators:changed")
	return nil
}
