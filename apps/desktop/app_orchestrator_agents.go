package main

import (
	"fmt"

	"qterm/internal/agentpick"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
)

// Which agent an orchestrator's members run on.
//
// The user can say so per role, in Settings: an agent, and others to take over
// from it. That is theirs to decide, so for such a role the lead picks only
// among those. Any other role is the lead's call, and goes to the agent the
// orchestrator was started on when it makes none.

// pickForRole is what a member of a role runs on. asked is what whoever hires
// named, if anything. The error is for that agent.
func (a *App) pickForRole(o config.OrchestratorMeta, role orchestrators.RoleSpec, asked agentpick.Pick) (agentpick.Pick, error) {
	// Looking agents up can mean asking their CLIs, so only where it matters.
	named := asked != (agentpick.Pick{})
	var agents []agentpick.Agent
	if named || len(role.Agents) > 0 {
		var own []agentpick.Pick
		if own, agents = a.roleAgents(role); len(own) > 0 {
			return agentpick.FromList(own, asked.AdapterID, agents, a.health())
		}
	}
	pick := agentpick.Pick{AdapterID: o.AdapterID, Model: o.Model, Effort: o.Effort}
	if pick.AdapterID == "" {
		pick.AdapterID = a.crewAdapterID()
	}
	if named {
		var err error
		if pick, err = agentpick.Resolve(asked, pick, agents); err != nil {
			return agentpick.Pick{}, err
		}
	}
	if problem := a.agentProblem(pick.AdapterID); problem != "" {
		return agentpick.Pick{}, fmt.Errorf("%s can't take work right now: %s. Name another agent (list_agents).", agentName(pick.AdapterID), problem)
	}
	return pick, nil
}

// roleAgents are the agents the user set for a role, less any that can't be on a
// team any more, and all that can.
func (a *App) roleAgents(role orchestrators.RoleSpec) (own []agentpick.Pick, all []agentpick.Agent) {
	all = a.workAgents(a.canJoinTeam)
	return agentpick.Usable(role.Agents, all), all
}

// takesOver is who the user listed to carry a role's work on when its agent
// can't.
func (a *App) takesOver(role orchestrators.RoleSpec, from string) (agentpick.Pick, bool) {
	if len(role.Agents) == 0 {
		return agentpick.Pick{}, false
	}
	own, agents := a.roleAgents(role)
	return agentpick.Next(own, from, agents, a.health())
}

// leadPick is what a new orchestrator's lead runs on: what the user picked for
// it, else what they set for the role, else the default agent.
func (a *App) leadPick(asked agentpick.Pick, role orchestrators.RoleSpec) (agentpick.Pick, error) {
	if asked.AdapterID == "" && len(role.Agents) > 0 {
		if own, agents := a.roleAgents(role); len(own) > 0 {
			if pick, err := agentpick.FromList(own, "", agents, a.health()); err == nil {
				return pick, nil
			}
			// It says for itself what is wrong, to the user this time.
			return own[0], nil
		}
	}
	adapterID, err := a.crewAdapter(asked.AdapterID)
	asked.AdapterID = adapterID
	return asked, err
}
