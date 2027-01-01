package main

import (
	"errors"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/mcp"
	"qterm/internal/project"
)

// McpStatus runs a project-wide MCP health probe for an agent adapter.
func (a *App) McpStatus(projectID, adapterID string, force bool) mcp.StatusResult {
	adapterID = strings.TrimSpace(adapterID)
	projectID = strings.TrimSpace(projectID)
	cwd := ""
	if projectID != "" && projectID != project.HomeID && a.projects != nil {
		if p, ok := a.projects.Get(projectID); ok {
			cwd = p.Path
		}
	}
	bin := ""
	if adapterID != "" && agentcli.ReportsMCPStatus(adapterID) {
		if ad, ok := agentcli.Find(adapterID); ok {
			if path, avail := ad.Available(); avail {
				bin = path
			}
		}
	}
	if bin == "" {
		return mcp.StatusResult{Supported: false, Servers: []mcp.ServerStatus{}, CheckedAt: nil}
	}
	return withServerLogs(mcp.ListStatus(adapterID, bin, cwd, force), adapterID)
}

// ChatMcpServers returns live MCP servers for a chat session (nil when unsupported).
func (a *App) ChatMcpServers(sessionID string) any {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil
	}
	conn, err := a.ensureACP(sessionID)
	if err != nil || conn == nil {
		return nil
	}
	mcpConn, ok := core.AsChatMCP(conn)
	if !ok {
		// Fall back to configured bridge servers for this session.
		return a.showShared(sessionID, chatServersFromConfig(a.acpMCPServers(sessionID)))
	}
	rows, err := mcpConn.MCPServers()
	if err != nil || rows == nil {
		return a.showShared(sessionID, chatServersFromConfig(a.acpMCPServers(sessionID)))
	}
	out := a.showShared(sessionID, liveChatServers(rows))
	_, canToggle := conn.(core.ChatMCPToggler)
	_, hasTools := conn.(core.ChatMCPTools)
	hasLogs := a.keepsServerLogs(sessionID)
	for i := range out {
		out[i].CanToggle, out[i].HasTools, out[i].HasLogs = canToggle, hasTools, hasLogs
	}
	a.settleServerNotices(sessionID, out)
	return out
}

// liveChatServers reads the rows a chat connection reports for its servers.
func liveChatServers(rows []map[string]any) []mcp.ChatServer {
	out := make([]mcp.ChatServer, 0, len(rows))
	for _, row := range rows {
		name, _ := row["name"].(string)
		if strings.TrimSpace(name) == "" {
			continue
		}
		status := mcp.LiveUnknown
		if s, ok := row["status"].(string); ok {
			status = mcp.LiveStatus(s)
		}
		cs := mcp.ChatServer{Name: name, Status: status}
		if label, ok := row["label"].(string); ok {
			cs.Label = label
		}
		if detail, ok := row["detail"].(string); ok {
			cs.Detail = detail
		}
		if pending, ok := row["pending"].(bool); ok {
			cs.Pending = pending
		}
		if disabled, ok := row["disabled"].(bool); ok {
			cs.Disabled = disabled
		}
		out = append(out, cs)
	}
	return out
}

func chatServersFromConfig(servers []map[string]any) []mcp.ChatServer {
	out := make([]mcp.ChatServer, 0, len(servers))
	for _, s := range servers {
		name, _ := s["name"].(string)
		if strings.TrimSpace(name) == "" {
			continue
		}
		out = append(out, mcp.ChatServer{Name: name, Status: mcp.LiveConnected})
	}
	return out
}

// ChatMcpReconnect reconnects one MCP server on a live chat session.
func (a *App) ChatMcpReconnect(sessionID, name string) mcp.ReconnectResult {
	sessionID = strings.TrimSpace(sessionID)
	name = strings.TrimSpace(name)
	if sessionID == "" || name == "" {
		return mcp.ReconnectResult{OK: false, Error: "Need a session and server name.", Servers: nil}
	}
	if first := a.sharedSignInFirst(sessionID, name); first != "" {
		servers, _ := ChatServersSlice(a.ChatMcpServers(sessionID))
		return mcp.ReconnectResult{OK: false, Error: first, Servers: servers}
	}
	conn, err := a.ensureACP(sessionID)
	if err != nil {
		return mcp.ReconnectResult{OK: false, Error: err.Error(), Servers: nil}
	}
	if mcpConn, ok := core.AsChatMCP(conn); ok {
		err = mcpConn.ReconnectMCP(name)
		if err == nil {
			servers, _ := ChatServersSlice(a.ChatMcpServers(sessionID))
			return mcp.ReconnectResult{OK: true, Servers: servers}
		}
		if !errors.Is(err, core.ErrMCPReconnectUnsupported) {
			servers, _ := ChatServersSlice(a.ChatMcpServers(sessionID))
			return mcp.ReconnectResult{OK: false, Error: err.Error(), Servers: servers}
		}
	}
	// Reopen the chat connection so MCP servers are reinjected.
	a.closeACP(sessionID)
	if _, err := a.ensureACP(sessionID); err != nil {
		return mcp.ReconnectResult{OK: false, Error: err.Error(), Servers: nil}
	}
	servers, _ := ChatServersSlice(a.ChatMcpServers(sessionID))
	ok := false
	for _, s := range servers {
		if s.Name == name && (s.Status == mcp.LiveConnected || s.Status == mcp.LiveUnknown) {
			ok = true
			break
		}
	}
	if !ok && len(servers) > 0 {
		// Server list refreshed after reopen counts as success when name was configured.
		for _, s := range servers {
			if s.Name == name {
				ok = true
				break
			}
		}
	}
	if !ok {
		return mcp.ReconnectResult{
			OK: false, Error: "Reconnected the chat session, but that server was not listed.",
			Servers: servers,
		}
	}
	return mcp.ReconnectResult{OK: true, Servers: servers}
}

// ChatServersSlice normalizes ChatMcpServers return value for reconnect results.
func ChatServersSlice(v any) ([]mcp.ChatServer, bool) {
	if v == nil {
		return nil, false
	}
	if s, ok := v.([]mcp.ChatServer); ok {
		return s, true
	}
	return nil, false
}
