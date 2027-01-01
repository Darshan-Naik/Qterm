package main

import (
	"os"
	"slices"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/mcp"
	"qterm/internal/sharedmcp"
)

// Giving sessions the shared servers. Each is this app's own binary, told which
// one to be: an agent's command line, settings and logs hold nothing of it but
// that. A change is for sessions that start after it.

// sharedFor is what an agent working in cwd gets. One whose name the agent has
// a server under already is left out: the user's own set-up wins.
func (a *App) sharedFor(adapterID, cwd string) []sharedmcp.Server {
	if a.store == nil || adapterID == "" {
		return nil
	}
	list, err := a.sharedServers().store.List()
	if err != nil {
		println("shared MCP servers:", err.Error())
		return nil
	}
	if len(list) == 0 {
		return nil
	}
	own := ownServerNames(adapterID, cwd)
	return slices.DeleteFunc(list, func(s sharedmcp.Server) bool {
		return slices.Contains(s.OffFor, adapterID) || own[strings.ToLower(s.WireName())]
	})
}

// ownServerNames are the names an agent has servers of its own under, the
// project's included, as they would be to an agent.
func ownServerNames(adapterID, cwd string) map[string]bool {
	out := map[string]bool{}
	ad, _ := agentcli.Find(adapterID)
	manager, ok := core.AsMCPManager(ad)
	if !ok {
		return out
	}
	items := manager.List()
	if cwd != "" {
		items = append(items, manager.ListProject(cwd)...)
	}
	for _, item := range items {
		out[strings.ToLower(sharedmcp.WireName(item.Name))] = true
	}
	return out
}

// sharedLaunch is how an agent starts the shared servers it gets.
func (a *App) sharedLaunch(adapterID, cwd string) []core.NamedMCPServer {
	servers := a.sharedFor(adapterID, cwd)
	exe, err := os.Executable()
	if err != nil || len(servers) == 0 {
		return nil
	}
	out := make([]core.NamedMCPServer, len(servers))
	for i, s := range servers {
		out[i] = core.NamedMCPServer{Name: s.WireName(), MCPServer: core.MCPServer{
			Type: "stdio", Command: exe, Args: []string{sharedmcp.Command, s.ID},
			Env: map[string]string{sharedmcp.EnvDataDir: a.store.DataDir()},
		}}
	}
	return out
}

// sharedForChat is the same in the shape chats take servers in.
func (a *App) sharedForChat(sessionID string) []map[string]any {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return nil
	}
	var out []map[string]any
	for _, s := range a.sharedLaunch(sessionAdapterID(meta.AdapterID, meta.AgentCLI), a.chatCwd(meta)) {
		args, env := []any{}, []any{}
		for _, arg := range s.Args {
			args = append(args, arg)
		}
		for key, value := range s.Env {
			env = append(env, map[string]any{"name": key, "value": value})
		}
		out = append(out, map[string]any{"name": s.Name, "command": s.Command, "args": args, "env": env})
	}
	return out
}

// sharedInSession finds the shared server a session has under a name.
func (a *App) sharedInSession(sessionID, name string) (sharedmcp.Server, bool) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return sharedmcp.Server{}, false
	}
	for _, s := range a.sharedFor(sessionAdapterID(meta.AdapterID, meta.AgentCLI), a.chatCwd(meta)) {
		if s.WireName() == name {
			return s, true
		}
	}
	return sharedmcp.Server{}, false
}

// showShared has a session's shared servers listed by the user's own names, and
// one without its sign-in as that: to the agent it is up, and has no tools.
func (a *App) showShared(sessionID string, servers []mcp.ChatServer) []mcp.ChatServer {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || len(servers) == 0 {
		return servers
	}
	shared := a.sharedFor(sessionAdapterID(meta.AdapterID, meta.AgentCLI), a.chatCwd(meta))
	for i := range servers {
		at := slices.IndexFunc(shared, func(s sharedmcp.Server) bool { return s.WireName() == servers[i].Name })
		if at < 0 {
			continue
		}
		s := shared[at]
		if s.Name != servers[i].Name {
			servers[i].Label = s.Name
		}
		if servers[i].Status != mcp.LiveFailed && !servers[i].Disabled && a.sharedNeedsSignIn(s) {
			servers[i].Status, servers[i].Detail, servers[i].Pending = mcp.LiveNeedsAuth, sharedSignInWhere, false
		}
	}
	return servers
}

const sharedSignInWhere = "Sign in to it in Settings, under MCP servers."

func (a *App) sharedNeedsSignIn(s sharedmcp.Server) bool {
	return s.OAuth && !a.sharedServers().store.SignedIn(s)
}

// sharedSignInFirst is what to say where a session's server can't be connected
// by the agent, since it is the app that signs in to it; "" for any other.
func (a *App) sharedSignInFirst(sessionID, name string) string {
	s, ok := a.sharedInSession(sessionID, name)
	if !ok || !a.sharedNeedsSignIn(s) {
		return ""
	}
	return "Sign in to " + s.Name + " in Settings, under MCP servers. This chat has its tools once you have."
}
