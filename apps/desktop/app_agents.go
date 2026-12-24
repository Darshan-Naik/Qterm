package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli"
)

// Which agent a session, bot or orchestrator runs on.

// defaultAdapterID is the configured default agent, else the first one
// installed (then the first one on PATH). "" when there is none.
func (a *App) defaultAdapterID() string {
	return a.pickAdapter(func(agentcli.Adapter) bool { return true })
}

// crewAdapterID is the default agent for bots and orchestrators, which work through
// the app's own tools and only in the chat view.
func (a *App) crewAdapterID() string {
	return a.pickAdapter(func(ad agentcli.Adapter) bool { return agentcli.TakesAppTools(ad) && a.hasChatView(ad.ID()) })
}

func (a *App) hasChatView(adapterID string) bool {
	_, ok := a.chatProvider(adapterID)
	return ok
}

// crewAdapter is the agent a bot or an orchestrator member runs: the one asked for, or
// the default one.
func (a *App) crewAdapter(wanted string) (string, error) {
	wanted = strings.TrimSpace(wanted)
	if wanted == "" {
		if id := a.crewAdapterID(); id != "" {
			return id, nil
		}
		return "", fmt.Errorf("No agent here can run a bot or join an orchestrator. Install one with a chat view first.")
	}
	if err := checkCrewAdapter(wanted); err != nil {
		return "", err
	}
	if a.isProviderDisabled(wanted) || !a.hasChatView(wanted) {
		return "", fmt.Errorf("That agent can’t run a bot or join an orchestrator: it has no chat view here.")
	}
	return wanted, nil
}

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
// a bot or an orchestrator. An unknown id is left for the session to report.
func checkCrewAdapter(adapterID string) error {
	if ad, ok := agentcli.Find(adapterID); ok && !agentcli.TakesAppTools(ad) {
		return fmt.Errorf("%s can’t use Qterm’s tools, so it can’t run a bot or join an orchestrator. Pick another agent.", ad.Name())
	}
	return nil
}
