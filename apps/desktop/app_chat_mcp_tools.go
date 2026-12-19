package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/mcp"
)

// ChatMcpToggle turns one MCP server off, or back on, for this session alone.
func (a *App) ChatMcpToggle(sessionID, name string, enabled bool) mcp.ReconnectResult {
	sessionID = strings.TrimSpace(sessionID)
	name = strings.TrimSpace(name)
	if sessionID == "" || name == "" {
		return mcp.ReconnectResult{OK: false, Error: "Need a session and server name."}
	}
	conn, ok := a.acpConn(sessionID)
	if !ok {
		return mcp.ReconnectResult{OK: false, Error: "This session's agent isn't running."}
	}
	t, ok := conn.(core.ChatMCPToggler)
	if !ok {
		return mcp.ReconnectResult{OK: false, Error: "This agent can't turn servers off per session."}
	}
	err := t.ToggleMCP(name, enabled)
	servers, _ := ChatServersSlice(a.ChatMcpServers(sessionID))
	if err != nil {
		return mcp.ReconnectResult{OK: false, Error: err.Error(), Servers: servers}
	}
	return mcp.ReconnectResult{OK: true, Servers: servers}
}

// ChatMcpTools lists the tools one connected server offers the session,
// with what the agent may do with each. Nil when the agent can't say.
func (a *App) ChatMcpTools(sessionID, name string) []mcp.ChatTool {
	conn, ok := a.acpConn(strings.TrimSpace(sessionID))
	if !ok {
		return nil
	}
	lister, ok := conn.(core.ChatMCPTools)
	if !ok {
		return nil
	}
	tools, err := lister.MCPTools(name)
	if err != nil {
		return nil
	}
	chosen := map[string]string{}
	if perms, cwd, ok := a.mcpToolPermissions(sessionID); ok {
		if got, err := perms.ReadMCPToolPermissions(cwd, name); err == nil {
			chosen = got
		}
	}
	out := make([]mcp.ChatTool, 0, len(tools))
	for _, t := range tools {
		perm := chosen[t.Name]
		if perm == "" {
			perm = chosen["*"]
		}
		out = append(out, mcp.ChatTool{Name: t.Name, Description: t.Description, Permission: perm})
	}
	return out
}

// ChatMcpSetToolPermission sets what the agent may do with one tool of a
// server in the session's project ("" clears the tool's own rule).
func (a *App) ChatMcpSetToolPermission(sessionID, name, tool, permission string) error {
	perms, cwd, ok := a.mcpToolPermissions(strings.TrimSpace(sessionID))
	if !ok {
		return fmt.Errorf("This agent has no per-tool permissions.")
	}
	return perms.SetMCPToolPermission(cwd, strings.TrimSpace(name), strings.TrimSpace(tool), permission)
}

func (a *App) mcpToolPermissions(sessionID string) (core.MCPToolPermissions, string, bool) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return nil, "", false
	}
	provider, ok := a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	if !ok {
		return nil, "", false
	}
	perms, ok := core.AsMCPToolPermissions(provider)
	if !ok {
		return nil, "", false
	}
	cwd := a.chatCwd(meta)
	if cwd == "" {
		return nil, "", false
	}
	return perms, cwd, true
}
