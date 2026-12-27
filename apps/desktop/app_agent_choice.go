package main

import (
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// Which agent, model and effort a piece of work goes to, when it isn't the user
// picking. The rules are in internal/agentpick; this is what there is to pick
// from here.

// canWorkUnattended: only the chat view can be driven, watched and answered
// with nobody at a terminal.
func (a *App) canWorkUnattended(ad agentcli.Adapter) bool { return a.hasChatView(ad.ID()) }

// canJoinTeam: a team member needs the app's own tools as well, to be on a team
// at all.
func (a *App) canJoinTeam(ad agentcli.Adapter) bool {
	return a.canWorkUnattended(ad) && agentcli.TakesAppTools(ad)
}

// workAgents are the agents switched on that work can be given to.
func (a *App) workAgents(fits func(agentcli.Adapter) bool) []agentpick.Agent {
	installs := map[string]agentcli.CLIInstall{}
	for _, row := range agentcli.CLIInstalls(false) {
		installs[row.AdapterID] = row
	}
	var out []agentpick.Agent
	for _, ad := range agentcli.AgentAdapters() {
		if a.isProviderDisabled(ad.ID()) || !fits(ad) {
			continue
		}
		row := installs[ad.ID()]
		agent := a.workAgent(ad.ID())
		agent.Installed, agent.SignedOut = row.Installed, row.AuthStatus == core.AuthNotSignedIn
		out = append(out, agent)
	}
	return out
}

// workAgent is one agent by its id, taken to be installed and signed in: what is
// known to be wrong with it is the health's to say.
func (a *App) workAgent(adapterID string) agentpick.Agent {
	agent := agentpick.Agent{ID: adapterID, Name: agentName(adapterID), Installed: true}
	if a.chatCatalog != nil {
		agent.Models, agent.Guessed = a.chatCatalog.KnownModels(adapterID), !a.chatCatalog.HasRun(adapterID)
	}
	return agent
}

// agentProblem is what stands in the way of giving an agent work right now, in
// words for another agent; "" when nothing does.
func (a *App) agentProblem(adapterID string) string {
	return a.health().Problem(a.workAgent(adapterID))
}

// pickOf is what a session runs on now: what a tool falls back to when no agent
// is named.
func (a *App) pickOf(meta config.SessionMeta) agentpick.Pick {
	pick := agentpick.Pick{AdapterID: sessionAdapterID(meta.AdapterID, meta.AgentCLI)}
	if a.chat != nil && a.isChatView(meta.ID) {
		now := a.chat.InForce(meta.ID)
		pick.Model, pick.Effort = now.Model, now.Effort
	}
	return pick
}

// modeOf is the permission mode a session is in; "" for one in a terminal,
// which isn't known here.
func (a *App) modeOf(sessionID string) string {
	if a.chat == nil || !a.isChatView(sessionID) {
		return ""
	}
	return a.chat.PermissionMode(sessionID)
}

// workMode is the mode work handed on runs in: that of whoever hands it on, or
// what the user last chose for the agent, and never more than the first. From a
// terminal it starts as the user's own next chat would.
func (a *App) workMode(from config.SessionMeta, adapterID string) string {
	limit := a.modeOf(from.ID)
	usual := a.store.Get().ChatDefaults[adapterID].PermissionMode
	switch {
	case limit == "":
		return usual
	case usual == "" || adapterID == sessionAdapterID(from.AdapterID, from.AgentCLI):
		return limit
	}
	return agentpick.NoMoreThan(chat.NormalizePermissionMode(usual), limit)
}
