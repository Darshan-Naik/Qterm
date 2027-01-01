package main

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/mcp"
)

// serverSignInNeeded is what a tool server's failed call says when the
// fault is a sign-in, however the server words it.
var serverSignInNeeded = regexp.MustCompile(`(?i)\b401\b|unauthori[sz]ed|needs? auth|not authenticated|authentication (required|failed)|re-?authori[sz]|re-?authenticate|sign in again|needs additional permissions|token (has )?expired|invalid[_ ]token`)

// Looks at a new connection's servers: soon after it starts, and once more
// for any that were still connecting.
var serverCheckDelays = []time.Duration{4 * time.Second, 20 * time.Second}

// More reconnect buttons than this on one notice is noise; the rest are in
// the session's connector list.
const serverFixesShown = 4

// serverWireName is a server's name as it appears inside a tool's name
// (mcp__<server>__<tool>), where anything but letters, digits, "_" and "-"
// has become "_".
func serverWireName(name string) string {
	var b strings.Builder
	for _, r := range name {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	return b.String()
}

func serverLabel(s mcp.ChatServer) string {
	if s.Label != "" {
		return s.Label
	}
	return s.Name
}

// liveServers is what the session's open connection says about its tool
// servers; ok is false when there is no connection or it can't say.
func (a *App) liveServers(sessionID string) ([]mcp.ChatServer, core.ChatConnection, bool) {
	conn, ok := a.acpConn(sessionID)
	if !ok {
		return nil, nil, false
	}
	m, ok := core.AsChatMCP(conn)
	if !ok {
		return nil, conn, false
	}
	rows, err := m.MCPServers()
	if err != nil || rows == nil {
		return nil, conn, false
	}
	return a.showShared(sessionID, liveChatServers(rows)), conn, true
}

// diagnoseServerCall is told about a tool server call that failed: when
// that is because the server is down or signed out in this session, the
// call gets the way to clear it.
func (a *App) diagnoseServerCall(sessionID string, call chat.Item) {
	if a.chat == nil {
		return
	}
	parts := strings.SplitN(call.Name, "__", 3)
	wire := ""
	if len(parts) >= 2 {
		wire = parts[1]
	}
	servers, _, listed := a.liveServers(sessionID)
	var server *mcp.ChatServer
	for i := range servers {
		if serverWireName(servers[i].Name) == wire {
			server = &servers[i]
			break
		}
	}
	a.chat.SetToolFixes(sessionID, call.ID, a.serverCallFixes(sessionID, wire, server, listed, call.Result))
}

// serverCallFixes is what to offer on a failed call to server (nil when the
// session's servers couldn't be listed, or none matched wire).
func (a *App) serverCallFixes(sessionID, wire string, server *mcp.ChatServer, listed bool, result string) []chat.Fix {
	signedOut := serverSignInNeeded.MatchString(result)
	if server == nil {
		// An agent that can't list its servers still names the one it called.
		if signedOut && !listed && wire != "" {
			return []chat.Fix{a.authenticateFix(sessionID, wire, wire)}
		}
		return nil
	}
	signedOut = signedOut || server.Status == mcp.LiveNeedsAuth
	label := serverLabel(*server)
	var fixes []chat.Fix
	if signedOut {
		fixes = append(fixes, a.authenticateFix(sessionID, server.Name, label))
	}
	if signedOut || server.Status == mcp.LiveFailed {
		fixes = append(fixes, chat.Fix{Kind: "reconnect", Server: server.Name, Label: label})
	}
	if server.Status == mcp.LiveFailed && a.keepsServerLogs(sessionID) {
		fixes = append(fixes, chat.Fix{Kind: "logs", Server: server.Name, Label: label})
	}
	return fixes
}

// authenticateFix signs in to a server: with the agent's own command when
// the project's server list has one, else by reconnecting it (which starts
// the agent's sign-in).
func (a *App) authenticateFix(sessionID, server, label string) chat.Fix {
	fix := chat.Fix{Kind: "authenticate", Server: server, Label: label}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return fix
	}
	fix.Command = a.mcpLoginCommand(meta.ProjectID, sessionAdapterID(meta.AdapterID, meta.AgentCLI), server)
	return fix
}

// watchServers says, once a connection is up, which of its tool servers
// didn't connect; otherwise the first sign is the agent quietly not having
// a tool. Servers that only need signing in aren't named: that is their
// resting state for anyone who never uses them, and a call to one says so.
func (a *App) watchServers(sessionID string, conn core.ChatConnection) {
	if a.chat == nil {
		return
	}
	if _, ok := core.AsChatMCP(conn); !ok {
		return
	}
	id := chat.ServersNoticePrefix + uuid.NewString()[:8]
	go func() {
		for i, delay := range serverCheckDelays {
			time.Sleep(delay)
			if current, ok := a.acpConn(sessionID); !ok || current != conn {
				return
			}
			servers, _, ok := a.liveServers(sessionID)
			last := i == len(serverCheckDelays)-1
			if !ok {
				if last {
					return
				}
				continue
			}
			if failed := failedServers(servers); len(failed) > 0 {
				a.chat.UpsertItem(sessionID, serversNotice(id, failed, a.keepsServerLogs(sessionID)))
			}
			if !anyPending(servers) {
				return
			}
		}
	}()
}

// settleServerNotices keeps a "didn't connect" notice true: once its
// servers are up it goes, and while some still aren't it names only those.
func (a *App) settleServerNotices(sessionID string, servers []mcp.ChatServer) {
	if a.chat == nil {
		return
	}
	ids := a.chat.ItemIDsWithPrefix(sessionID, chat.ServersNoticePrefix)
	if len(ids) == 0 {
		return
	}
	failed := failedServers(servers)
	for _, id := range ids {
		if len(failed) > 0 {
			a.chat.UpsertItem(sessionID, serversNotice(id, failed, a.keepsServerLogs(sessionID)))
		} else {
			a.chat.RemoveItem(sessionID, id)
		}
	}
}

func failedServers(servers []mcp.ChatServer) []mcp.ChatServer {
	var out []mcp.ChatServer
	for _, s := range servers {
		if s.Status == mcp.LiveFailed {
			out = append(out, s)
		}
	}
	return out
}

func anyPending(servers []mcp.ChatServer) bool {
	for _, s := range servers {
		if s.Pending {
			return true
		}
	}
	return false
}

func serversNotice(id string, failed []mcp.ChatServer, logs bool) chat.Item {
	var text string
	if len(failed) == 1 {
		text = fmt.Sprintf("The tool server %s didn't connect.", serverLabel(failed[0]))
		if d := strings.TrimSpace(failed[0].Detail); d != "" {
			text = fmt.Sprintf("The tool server %s didn't connect: %s", serverLabel(failed[0]), d)
		}
	} else {
		names := make([]string, len(failed))
		for i, s := range failed {
			names[i] = serverLabel(s)
		}
		text = fmt.Sprintf("%d tool servers didn't connect: %s.", len(failed), strings.Join(names, ", "))
	}
	fixes := make([]chat.Fix, 0, serverFixesShown)
	for i, s := range failed {
		if i == serverFixesShown {
			break
		}
		fixes = append(fixes, chat.Fix{Kind: "reconnect", Server: s.Name, Label: serverLabel(s)})
	}
	// One server's log is worth a button; several are a click away in the
	// session's connector list.
	if logs && len(failed) == 1 {
		fixes = append(fixes, chat.Fix{Kind: "logs", Server: failed[0].Name, Label: serverLabel(failed[0])})
	}
	return chat.Item{Kind: "notice", ID: id, Tone: "error", Text: text, Fixes: fixes}
}
