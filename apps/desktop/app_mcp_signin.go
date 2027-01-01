package main

import (
	"errors"
	"os"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/mcp"
	"qterm/internal/project"
)

// Clearing what keeps an agent from one of its tool servers: signing in to it,
// and reading what the agent logged about its connection.

const eventMcpSignIn = "mcp:sign-in"

// McpSignIn is how signing in to a tool server went.
type McpSignIn struct {
	ProjectID string `json:"projectId"`
	AdapterID string `json:"adapterId"`
	// SessionID is the chat it was for, "" when there was none.
	SessionID string `json:"sessionId,omitempty"`
	Server    string `json:"server"`
	Label     string `json:"label"`
	OK        bool   `json:"ok"`
	// Error is why the server isn't connected in the chat though the sign-in
	// itself went through.
	Error string `json:"error,omitempty"`
}

// mcpSignIns are the terminals running a tool server's sign-in, by session id.
var mcpSignIns = struct {
	mu    sync.Mutex
	terms map[string]McpSignIn
}{terms: map[string]McpSignIn{}}

// SignInToMcpServer runs the agent's sign-in for one of its tool servers in a
// new visible terminal (it opens a browser) and returns its session id. Once
// that is done the server is connected again in the chat, when sessionID is
// one, and eventMcpSignIn says how it went. server is the agent's own name for
// it, label what the user knows it by.
func (a *App) SignInToMcpServer(sessionID, projectID, adapterID, server, label string) (string, error) {
	in := McpSignIn{
		ProjectID: strings.TrimSpace(projectID), AdapterID: strings.TrimSpace(adapterID),
		SessionID: strings.TrimSpace(sessionID), Server: strings.TrimSpace(server), Label: strings.TrimSpace(label),
	}
	if in.Label == "" {
		in.Label = in.Server
	}
	if first := a.sharedSignInFirst(in.SessionID, in.Server); first != "" {
		return "", errors.New(first)
	}
	command := a.mcpLoginCommand(in.ProjectID, in.AdapterID, in.Server)
	if command == "" {
		return "", errors.New("This agent has no sign-in for that server.")
	}
	cwd, _ := a.mcpPlace(in.SessionID, in.ProjectID, in.AdapterID)
	dto, err := a.createShellSession(in.ProjectID, "Sign in to "+in.Label, cwd, "", false)
	if err != nil {
		return "", err
	}
	mcpSignIns.mu.Lock()
	mcpSignIns.terms[dto.ID] = in
	mcpSignIns.mu.Unlock()
	go func() {
		time.Sleep(150 * time.Millisecond)
		_ = a.WriteSessionInternal(dto.ID, command+"\r")
	}()
	return dto.ID, nil
}

// mcpLoginCommand signs in to a server, as the agent's own list of them gives
// it; "" when it has none for it. A failed call may know the server only as
// its tools' names have it.
func (a *App) mcpLoginCommand(projectID, adapterID, server string) string {
	for _, s := range a.McpStatus(projectID, adapterID, false).Servers {
		name := titleOr(s.AgentName, s.Name)
		if s.AuthCommand != "" && (name == server || s.Name == server || serverWireName(name) == server) {
			return s.AuthCommand
		}
	}
	return ""
}

// mcpSignInFinished: the command in a terminal ended, or the terminal closed
// (gone). exitCode is -1 when the shell doesn't say.
func (a *App) mcpSignInFinished(terminalID string, exitCode int, gone bool) {
	mcpSignIns.mu.Lock()
	in, ok := mcpSignIns.terms[terminalID]
	delete(mcpSignIns.terms, terminalID)
	mcpSignIns.mu.Unlock()
	if !ok || gone || a.shuttingDown {
		return
	}
	go func() {
		if in.OK = exitCode <= 0; in.OK {
			if _, live := a.acpConn(in.SessionID); live {
				if res := a.ChatMcpReconnect(in.SessionID, in.Server); !res.OK {
					in.Error = titleOr(res.Error, "It didn't connect.")
				}
			}
			// Past the cached answer, for whatever lists the servers next.
			a.McpStatus(in.ProjectID, in.AdapterID, true)
		}
		a.emit(eventMcpSignIn, in)
	}()
}

// McpServerLog is what an agent logged about a tool server's connection.
type McpServerLog struct {
	// Folder is where the whole of it is, "" when there is nothing yet.
	Folder string            `json:"folder,omitempty"`
	Lines  []core.MCPLogLine `json:"lines"`
}

// McpServerLog reads the latest of what the agent logged about one server,
// where the chat runs or else in the project.
func (a *App) McpServerLog(sessionID, projectID, adapterID, server string) McpServerLog {
	out := McpServerLog{Lines: []core.MCPLogLine{}}
	cwd, keeper := a.mcpPlace(strings.TrimSpace(sessionID), strings.TrimSpace(projectID), strings.TrimSpace(adapterID))
	if keeper == nil || cwd == "" {
		return out
	}
	if dir := keeper.MCPLogDir(cwd, server); isDir(dir) {
		out.Folder = dir
	}
	out.Lines = append(out.Lines, keeper.ReadMCPLog(cwd, server)...)
	return out
}

// mcpPlace is the folder an agent's tool servers are looked at from, and what
// keeps their logs; nil for an agent that keeps none.
func (a *App) mcpPlace(sessionID, projectID, adapterID string) (string, core.MCPLogKeeper) {
	cwd := ""
	if meta, ok := a.sessionMeta(sessionID); ok {
		cwd = a.chatCwd(meta)
		if adapterID == "" {
			adapterID = sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		}
	} else if projectID != "" && projectID != project.HomeID && a.projects != nil {
		if p, ok := a.projects.Get(projectID); ok {
			cwd = p.Path
		}
	}
	if cwd == "" {
		cwd, _ = os.UserHomeDir()
	}
	ad, ok := agentcli.Find(adapterID)
	if !ok {
		return cwd, nil
	}
	keeper, _ := core.AsMCPLogKeeper(ad)
	return cwd, keeper
}

// keepsServerLogs reports whether the session's agent logs how its tool
// servers' connections go.
func (a *App) keepsServerLogs(sessionID string) bool {
	_, keeper := a.mcpPlace(sessionID, "", a.sessionAdapter(sessionID))
	return keeper != nil
}

func withServerLogs(res mcp.StatusResult, adapterID string) mcp.StatusResult {
	if ad, ok := agentcli.Find(adapterID); ok {
		_, res.HasLogs = core.AsMCPLogKeeper(ad)
	}
	return res
}
