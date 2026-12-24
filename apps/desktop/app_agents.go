package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli"
)

// Which agent a session, bot or team runs on.

// defaultAdapterID is the configured default agent, else the first one
// installed (then the first one on PATH). "" when there is none.
func (a *App) defaultAdapterID() string {
	return a.pickAdapter(func(agentcli.Adapter) bool { return true })
}

// crewAdapterID is the default agent for bots and teams, which work through
// the app's own tools.
func (a *App) crewAdapterID() string { return a.pickAdapter(agentcli.TakesAppTools) }

func (a *App) pickAdapter(fits func(agentcli.Adapter) bool) string {
	if a.store != nil {
		id := strings.TrimSpace(a.store.Get().DefaultAdapterID)
		if ad, ok := agentcli.Find(id); ok && id != "plain" && !a.isProviderDisabled(id) && fits(ad) {
			return id
		}
	}
	onPath := ""
	for _, ad := range agentcli.AgentAdapters() {
		if a.isProviderDisabled(ad.ID()) || !fits(ad) {
			continue
		}
		if ad.Installed() {
			return ad.ID()
		}
		if _, ok := ad.Available(); ok && onPath == "" {
			onPath = ad.ID()
		}
	}
	return onPath
}

// checkCrewAdapter refuses an agent that can't be handed the app's tools for
// a bot or a team. An unknown id is left for the session to report.
func checkCrewAdapter(adapterID string) error {
	if ad, ok := agentcli.Find(adapterID); ok && !agentcli.TakesAppTools(ad) {
		return fmt.Errorf("%s can’t use Qterm’s tools, so it can’t run a bot or join a team. Pick another agent.", ad.Name())
	}
	return nil
}
