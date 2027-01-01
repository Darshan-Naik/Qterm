package main

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/control"
	"qterm/internal/sharedmcp"
)

// Agents managing the shared MCP servers for the user. One more server is a
// command that runs for every agent, so but for switching one off the user is
// asked each time.

func (h *controlHost) ListSharedMCP(string, map[string]any) (any, error) {
	shared, err := h.app.SharedMCPServers()
	if err != nil {
		return nil, toolErr(err)
	}
	servers := make([]map[string]any, len(shared))
	for i, s := range shared {
		servers[i] = map[string]any{"name": s.Name, "type": s.Type, "status": s.Status, "tools": len(s.Tools), "offFor": s.OffFor}
		if s.Detail != "" {
			servers[i]["detail"] = s.Detail
		}
	}
	// Those of other projects are nobody's business here.
	found, err := h.app.AgentMCPServers()
	if err != nil {
		return nil, toolErr(err)
	}
	own := []map[string]any{}
	for _, f := range found {
		if f.Project == "" {
			own = append(own, map[string]any{"name": f.Name, "agents": f.Agents, "canMove": f.CanMove && !f.Shared})
		}
	}
	agents, err := h.app.SharedMCPAgents()
	return map[string]any{"shared": servers, "agentsOwn": own, "agents": agents}, toolErr(err)
}

func (h *controlHost) sharedNamed(name string) (sharedmcp.Server, error) {
	list, err := h.app.sharedServers().store.List()
	if err != nil {
		return sharedmcp.Server{}, toolErr(err)
	}
	for _, s := range list {
		if sharedmcp.SameName(s.Name, name) {
			return s, nil
		}
	}
	return sharedmcp.Server{}, control.Fail(fmt.Sprintf("There is no shared server %q. See list_shared_mcp.", name))
}

func (h *controlHost) UpdateSharedMCP(caller string, args map[string]any) (any, error) {
	action, name, agent := argString(args, "action"), argString(args, "name"), argString(args, "agentId")
	if name == "" {
		return nil, control.Fail("Need the server's name.")
	}
	var done SharedMCPServer
	var err error
	switch action {
	case "add":
		server := core.MCPServer{
			Command: argString(args, "command"), Args: argStrings(args, "args"), URL: argString(args, "url"),
			Env: argTexts(args, "env"), Headers: argTexts(args, "headers"),
		}
		if _, err := h.sharedNamed(name); err == nil {
			return nil, control.Fail(fmt.Sprintf("There is already a shared server %q.", name))
		}
		if err := h.confirmed(caller, askToShare(name, server, true)); err != nil {
			return nil, err
		}
		done, err = h.app.SaveSharedMCPServer("", name, server)
	case "move":
		found, problem := foundServer(name, []string{agent})
		if problem != nil {
			return nil, toolErr(problem)
		}
		ask := askToShare(name, found[0].server, false)
		ask.Reason = "It is taken out of " + found[0].agent.Name() + "’s own settings. " + ask.Reason
		if err := h.confirmed(caller, ask); err != nil {
			return nil, err
		}
		done, err = h.app.MoveMCPServerToShared(name, []string{agent}, false)
	case "remove":
		server, problem := h.sharedNamed(name)
		if problem != nil {
			return nil, problem
		}
		if err := h.confirmed(caller, chat.Approval{
			ToolName: "update_shared_mcp", Title: "Remove the shared MCP server “" + server.Name + "”",
			Reason: "No agent has it any more. Its keys and sign-in are forgotten.",
		}); err != nil {
			return nil, err
		}
		if err := h.app.RemoveSharedMCPServer(server.ID); err != nil {
			return nil, toolErr(err)
		}
		return map[string]any{"ok": true, "removed": server.Name}, nil
	case "on", "off":
		server, problem := h.sharedNamed(name)
		if problem != nil {
			return nil, problem
		}
		agents, _ := h.app.SharedMCPAgents()
		i := slices.IndexFunc(agents, func(a SharedMCPAgent) bool { return a.AdapterID == agent })
		if i < 0 {
			return nil, control.Fail("Need an agentId, from list_shared_mcp.")
		}
		if action == "on" {
			if err := h.confirmed(caller, chat.Approval{
				ToolName: "update_shared_mcp", Title: "Give " + agents[i].Name + " the MCP server “" + server.Name + "”",
			}); err != nil {
				return nil, err
			}
		}
		if err := h.app.SetSharedMCPAgent(server.ID, agent, action == "on"); err != nil {
			return nil, toolErr(err)
		}
		return map[string]any{"ok": true, "name": server.Name, "agentId": agent, "on": action == "on"}, nil
	default:
		return nil, control.Fail(fmt.Sprintf(`"action" has to be one of: %s.`, strings.Trim(fmt.Sprint(control.SharedMCPActions), "[]")))
	}
	if err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{"ok": true, "name": done.Name, "status": done.Status, "note": "Being checked now: list_shared_mcp says how it went. Agents have it from their next start."}, nil
}

// askToShare shows all of what would run, or be called, for every agent. The
// values are shown where the agent wrote them (values), and not where they are
// the user's own keys.
func askToShare(name string, server core.MCPServer, values bool) chat.Approval {
	settings := func(m map[string]string) string {
		rows := slices.Sorted(maps.Keys(m))
		for i, key := range rows {
			if value := m[key]; values && value != "" {
				rows[i] += "=" + value
			}
		}
		return strings.Join(rows, "\n")
	}
	ask := chat.Approval{
		ToolName: "update_shared_mcp", Title: "Share the MCP server “" + name + "” with every agent",
		Reason: "Every agent can use its tools from its next start.",
	}
	show := func(what, value string) {
		if value != "" {
			ask.Changes = append(ask.Changes, chat.ApprovalChange{Name: what, To: value, Text: true})
		}
	}
	if server.URL != "" {
		show("Address", server.URL)
		show("Headers", settings(server.Headers))
		return ask
	}
	words := []string{core.ShellQuote(server.Command)}
	for _, arg := range server.Args {
		words = append(words, core.ShellQuote(arg))
	}
	show("Runs on this computer", strings.Join(words, " "))
	show("Environment", settings(server.Env))
	return ask
}

func argTexts(args map[string]any, key string) map[string]string {
	given, _ := args[key].(map[string]any)
	out := make(map[string]string, len(given))
	for name, value := range given {
		out[name] = fmt.Sprint(value)
	}
	return out
}
