package main

import (
	"cmp"
	"errors"
	"fmt"
	"maps"
	"net/url"
	"slices"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/sharedmcp"
)

// The servers each agent has in its own configuration, and making one of them
// shared.

// FoundMCPAgent is an agent that has a server.
type FoundMCPAgent struct {
	AdapterID string `json:"adapterId"`
	Name      string `json:"name"`
}

// FoundMCPServer is a server in the agents' own configuration.
type FoundMCPServer struct {
	Name string `json:"name"`
	Type string `json:"type"`
	// Target is its command or address, without what may be a key.
	Target string          `json:"target"`
	Agents []FoundMCPAgent `json:"agents"`
	// Project is the folder of the one it is for, "" when it is for all.
	Project string `json:"project"`
	CanMove bool   `json:"canMove"`
	// Shared: there is a shared one with its name or address.
	Shared bool `json:"shared"`
}

// serverTarget is what makes two entries the same server.
func serverTarget(s core.MCPServer) string {
	if s.Remote() {
		return strings.TrimSuffix(s.URL, "/")
	}
	return strings.Join(append([]string{s.Command}, s.Args...), "\x00")
}

func shownTarget(s core.MCPServer) string {
	if !s.Remote() {
		return s.Summary()
	}
	u, err := url.Parse(s.URL)
	if err != nil {
		return ""
	}
	return (&url.URL{Scheme: u.Scheme, Host: u.Host, Path: u.Path}).String()
}

// AgentMCPServers lists the servers the agents on this computer have
// themselves, one that several have only once.
func (a *App) AgentMCPServers() ([]FoundMCPServer, error) {
	shared, err := a.sharedServers().store.List()
	if err != nil {
		return nil, err
	}
	out := []FoundMCPServer{}
	at := map[string]int{}
	add := func(ad core.Adapter, project string, manager core.MCPManager, items []core.ToolItem) {
		for _, item := range items {
			if item.System || item.MCP == nil {
				continue
			}
			server := *item.MCP
			canMove := false
			if project == "" {
				_, canMove = core.PortableMCP(manager, item.Name)
			}
			key := strings.Join([]string{project, item.Name, serverTarget(server)}, "\x01")
			i, known := at[key]
			if !known {
				i = len(out)
				at[key] = i
				out = append(out, FoundMCPServer{
					Name: item.Name, Type: server.Type, Target: shownTarget(server), Project: project, CanMove: canMove,
					Shared: slices.ContainsFunc(shared, func(s sharedmcp.Server) bool {
						return sharedmcp.SameName(s.Name, item.Name) || serverTarget(s.Config) == serverTarget(server)
					}),
				})
			}
			out[i].CanMove = out[i].CanMove && canMove
			who := FoundMCPAgent{ad.ID(), ad.Name()}
			if !slices.Contains(out[i].Agents, who) {
				out[i].Agents = append(out[i].Agents, who)
			}
		}
	}
	for _, ad := range agentcli.All() {
		manager, ok := core.AsMCPManager(ad)
		if _, here := ad.Available(); !here || !ok {
			continue
		}
		add(ad, "", manager, manager.List())
		for _, p := range a.store.Get().Projects {
			add(ad, p.Path, manager, manager.ListProject(p.Path))
		}
	}
	slices.SortStableFunc(out, func(x, y FoundMCPServer) int {
		return cmp.Or(cmp.Compare(x.Project, y.Project), cmp.Compare(strings.ToLower(x.Name), strings.ToLower(y.Name)))
	})
	return out, nil
}

// foundIn is one agent's own copy of a server.
type foundIn struct {
	agent  core.Adapter
	server core.MCPServer
	off    bool
}

// MoveMCPServerToShared shares a server the agents have themselves, and takes it
// out of their own configuration, or with keep leaves it there. An error after
// it was shared names who still has it: moving it again finishes that.
func (a *App) MoveMCPServerToShared(name string, adapterIDs []string, keep bool) (SharedMCPServer, error) {
	found, err := foundServer(name, adapterIDs)
	if err != nil {
		return SharedMCPServer{}, err
	}
	s := a.sharedServers()
	list, err := s.store.List()
	if err != nil {
		return SharedMCPServer{}, err
	}
	var server sharedmcp.Server
	if i := slices.IndexFunc(list, func(o sharedmcp.Server) bool { return sharedmcp.SameName(o.Name, name) }); i >= 0 {
		// One that was shared before, and that some agent was left with.
		if server = list[i]; !sameServer(server.Config, found[0].server) {
			return SharedMCPServer{}, fmt.Errorf("There is already another shared server called %s.", server.Name)
		}
	} else {
		if server, err = s.store.Save("", name, found[0].server); err != nil {
			return SharedMCPServer{}, err
		}
		for _, f := range found {
			if f.off {
				// It was off there, and sharing it is no reason to switch it on.
				if err := s.store.SetAgent(server.ID, f.agent.ID(), false); err != nil {
					return SharedMCPServer{}, err
				}
			}
		}
	}
	_, _ = a.beginCheck(server.ID, false)
	if !keep {
		// Only now that it is kept here.
		var left []string
		var why error
		for _, f := range found {
			if err := a.RemoveMcpServer(f.agent.ID(), name, core.MCPScopeUser, ""); err != nil {
				left = append(left, f.agent.Name())
				why = err
			}
		}
		if len(left) > 0 {
			return SharedMCPServer{}, fmt.Errorf("%s is shared now, but couldn’t be taken out of %s: %w", server.Name, strings.Join(left, " and "), sharedmcp.Said(why, found[0].server))
		}
	}
	if server, err = s.store.Get(server.ID); err != nil {
		return SharedMCPServer{}, err
	}
	return a.sharedServerView(server), nil
}

// foundServer reads a server from each of the agents, which have to agree on
// it: what only one of them knows would be lost.
func foundServer(name string, adapterIDs []string) ([]foundIn, error) {
	var found []foundIn
	for _, id := range adapterIDs {
		ad, _ := agentcli.Find(id)
		manager, ok := core.AsMCPManager(ad)
		if !ok {
			return nil, errors.New("That agent keeps no MCP servers the app can read.")
		}
		items := manager.List()
		i := slices.IndexFunc(items, func(item core.ToolItem) bool { return item.Name == name && !item.System })
		if i < 0 {
			return nil, fmt.Errorf("%s has no server called %s any more.", ad.Name(), name)
		}
		server, ok := core.PortableMCP(manager, name)
		if !ok {
			return nil, fmt.Errorf("%s has settings for %s that only it understands, so it can’t be shared as it is.", ad.Name(), name)
		}
		if len(found) > 0 && !sameServer(found[0].server, server) {
			return nil, fmt.Errorf("%s and %s have different settings for %s. Choose one of them.", found[0].agent.Name(), ad.Name(), name)
		}
		found = append(found, foundIn{ad, server, !items[i].Enabled})
	}
	if len(found) == 0 {
		return nil, errors.New("Choose the agents to take it from.")
	}
	return found, nil
}

func sameServer(x, y core.MCPServer) bool {
	return x.Remote() == y.Remote() && serverTarget(x) == serverTarget(y) && maps.Equal(x.Env, y.Env) && maps.Equal(x.Headers, y.Headers)
}
