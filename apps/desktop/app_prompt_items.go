package main

import (
	"strings"
	"sync"

	"qterm/internal/agentcli"
	"qterm/internal/chat"
)

var promptItems = sync.OnceValue(func() *agentcli.PromptItemsCache {
	return agentcli.NewPromptItemsCache(agentcli.ListPromptItems)
})

// PromptItems lists what a prompt can call by name in a folder, for a box with
// no running chat: the commands the agent last listed there with any skill
// installed since, and its MCP servers.
func (a *App) PromptItems(adapterID, folder string) agentcli.PromptItems {
	adapterID, folder = strings.TrimSpace(adapterID), strings.TrimSpace(folder)
	if adapterID == "" {
		adapterID = a.defaultAdapterID()
	}
	items := promptItems().Get(adapterID, folder)
	if a.chatCatalog != nil {
		items.Commands = mergeCommands(a.chatCatalog.KnownCommands(adapterID, folder), items.Commands)
	}
	return items
}

// mergeCommands puts what the agent listed first, then installed skills it
// hadn't.
func mergeCommands(known []chat.CommandInfo, installed []agentcli.ChatCommand) []agentcli.ChatCommand {
	out := make([]agentcli.ChatCommand, 0, len(known)+len(installed))
	seen := make(map[string]bool, len(known))
	for _, c := range known {
		seen[strings.TrimPrefix(c.Name, "/")] = true
		out = append(out, agentcli.ChatCommand(c))
	}
	for _, c := range installed {
		if !seen[c.Name] {
			out = append(out, c)
		}
	}
	return out
}

// rememberCommands keeps what a chat's agent listed, for the boxes in that
// folder that have no chat to ask.
func (a *App) rememberCommands(sessionID string, commands []agentcli.ChatCommand) {
	meta, ok := a.sessionMeta(sessionID)
	if a.chatCatalog == nil || !ok || len(commands) == 0 {
		return
	}
	known := make([]chat.CommandInfo, len(commands))
	for i, c := range commands {
		known[i] = chat.CommandInfo(c)
	}
	a.chatCatalog.RememberCommands(sessionAdapterID(meta.AdapterID, meta.AgentCLI), a.chatCwd(meta), known)
}

// toolsChanged drops what was cached about an agent's plugins, skills and servers.
func (a *App) toolsChanged(cliID string) {
	a.agentPlugins().Bust(cliID)
	promptItems().Bust(cliID)
}
