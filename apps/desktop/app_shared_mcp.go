package main

import (
	"cmp"
	"context"
	"errors"
	"maps"
	"reflect"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/sharedmcp"
)

// MCP servers the user adds once, for every agent: kept and run by
// internal/sharedmcp. What is here is what Settings shows and does with them;
// how sessions get them is app_shared_mcp_sessions.go, and those the agents
// have themselves are app_shared_mcp_found.go.

const (
	eventSharedMCPChanged = "shared-mcp:changed"
	sharedMCPChecking     = "checking"
)

// SharedMCPServer is a shared server as a page is given it. The keys of Env and
// Headers are real; their values never leave the engine.
type SharedMCPServer struct {
	ID      string            `json:"id"`
	Name    string            `json:"name"`
	Type    string            `json:"type"`
	Command string            `json:"command"`
	Args    []string          `json:"args"`
	URL     string            `json:"url"`
	Env     map[string]string `json:"env"`
	Headers map[string]string `json:"headers"`
	// ClientID is the user's own, for a server that doesn't let the app register.
	ClientID string `json:"clientId,omitempty"`
	// OffFor are the agents it is switched off for.
	OffFor   []string `json:"offFor"`
	OAuth    bool     `json:"oauth"`
	SignedIn bool     `json:"signedIn"`
	// Status is unknown, checking, connected, needs-auth or failed.
	Status    string           `json:"status"`
	Detail    string           `json:"detail"`
	CheckedAt int64            `json:"checkedAt"` // unix milliseconds
	Tools     []sharedmcp.Tool `json:"tools"`
}

// SharedMCPSignIn is a sign-in under way: the page the user agrees on.
type SharedMCPSignIn struct {
	URL string `json:"url"`
}

// SharedMCPAgent is an agent that can be given shared servers.
type SharedMCPAgent struct {
	AdapterID string `json:"adapterId"`
	Name      string `json:"name"`
	// Terminal: its terminal sessions get them too, not only its chats.
	Terminal bool `json:"terminal"`
}

// sharedMCP is the shared servers' files, and what is going on with them.
type sharedMCP struct {
	once    sync.Once
	store   *sharedmcp.Store
	signIns *sharedmcp.SignIns

	mu sync.Mutex
	// checks are the latest under way, by server.
	checks map[string]*sharedCheck
}

// sharedCheck is a server being asked how it is. Whoever wants to know
// meanwhile waits for the same answer.
type sharedCheck struct {
	server sharedmcp.Server
	done   chan struct{}
}

func (a *App) sharedServers() *sharedMCP {
	s := &a.sharedMCPs
	s.once.Do(func() {
		s.store = sharedmcp.Open(a.store.DataDir())
		s.signIns = sharedmcp.NewSignIns(s.store, a.sharedSignInEnded)
		s.checks = map[string]*sharedCheck{}
	})
	return s
}

func (a *App) sharedServerView(server sharedmcp.Server) SharedMCPServer {
	s := a.sharedServers()
	c := server.Config
	out := SharedMCPServer{
		ID: server.ID, Name: server.Name, Type: c.Type, Command: c.Command, Args: append([]string{}, c.Args...), URL: c.URL,
		Env: keysOnly(c.Env), Headers: keysOnly(c.Headers), ClientID: c.ClientID,
		OffFor: append([]string{}, server.OffFor...), OAuth: server.OAuth, SignedIn: s.store.SignedIn(server),
		Status: cmp.Or(server.Check.Status, sharedmcp.StatusUnknown), Detail: server.Check.Detail,
		CheckedAt: server.Check.At, Tools: append([]sharedmcp.Tool{}, server.Check.Tools...),
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.checks[server.ID] != nil {
		out.Status, out.Detail = sharedMCPChecking, ""
	}
	return out
}

func keysOnly(m map[string]string) map[string]string {
	out := make(map[string]string, len(m))
	for key := range maps.Keys(m) {
		out[key] = ""
	}
	return out
}

// SharedMCPServers lists the shared servers, in the order they were added.
func (a *App) SharedMCPServers() ([]SharedMCPServer, error) {
	list, err := a.sharedServers().store.List()
	if err != nil {
		return nil, err
	}
	out := make([]SharedMCPServer, len(list))
	for i, server := range list {
		out[i] = a.sharedServerView(server)
	}
	return out, nil
}

// SaveSharedMCPServer adds a server (id "") or changes one. An env or header
// key sent with no value keeps the one it has; a key left out is removed.
func (a *App) SaveSharedMCPServer(id, name string, config core.MCPServer) (SharedMCPServer, error) {
	s := a.sharedServers()
	id = strings.TrimSpace(id)
	if id != "" {
		if was, err := s.store.Get(id); err == nil && was.Config.URL != strings.TrimSpace(config.URL) {
			s.signIns.Cancel(id)
		}
	}
	server, err := s.store.Save(id, name, config)
	if err != nil {
		return SharedMCPServer{}, err
	}
	_, _ = a.beginCheck(server.ID, false)
	return a.sharedServerView(server), nil
}

// RemoveSharedMCPServer takes a server from every agent, its sign-in included.
func (a *App) RemoveSharedMCPServer(id string) error {
	s := a.sharedServers()
	s.signIns.Cancel(id)
	defer a.emit(eventSharedMCPChanged)
	return s.store.Remove(id)
}

// SetSharedMCPAgent switches a server on or off for one agent.
func (a *App) SetSharedMCPAgent(id, adapterID string, on bool) error {
	if _, ok := agentcli.Find(adapterID); !ok {
		return errors.New("There is no such agent.")
	}
	defer a.emit(eventSharedMCPChanged)
	return a.sharedServers().store.SetAgent(id, adapterID, on)
}

// CheckSharedMCPServer connects to a server as an agent would, and says how
// that went.
func (a *App) CheckSharedMCPServer(id string) (SharedMCPServer, error) {
	check, err := a.beginCheck(id, false)
	if err != nil {
		return SharedMCPServer{}, err
	}
	<-check.done
	server, err := a.sharedServers().store.Get(id)
	if err != nil {
		return SharedMCPServer{}, err
	}
	return a.sharedServerView(server), nil
}

// beginCheck asks a server how it is, behind the caller, or joins who is asking
// already. What was asked before the server was changed is no answer, and fresh
// says the same of any other reason.
func (a *App) beginCheck(id string, fresh bool) (*sharedCheck, error) {
	s := a.sharedServers()
	server, err := s.store.Get(id)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	if now := s.checks[id]; now != nil && !fresh && reflect.DeepEqual(now.server.Config, server.Config) {
		s.mu.Unlock()
		return now, nil
	}
	check := &sharedCheck{server: server, done: make(chan struct{})}
	s.checks[id] = check
	s.mu.Unlock()
	a.emit(eventSharedMCPChanged)
	go func() {
		got, oauth := s.store.Ask(context.Background(), server)
		s.mu.Lock()
		if s.checks[id] == check {
			// One that was changed or removed meanwhile has no use for it.
			_ = s.store.Checked(server, got, oauth)
			delete(s.checks, id)
		}
		s.mu.Unlock()
		close(check.done)
		a.emit(eventSharedMCPChanged)
	}()
	return check, nil
}

// SignInSharedMCPServer starts signing in to a server and returns the page to
// open for it. How it ends shows in the server's status.
func (a *App) SignInSharedMCPServer(id string) (SharedMCPSignIn, error) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	page, err := a.sharedServers().signIns.Start(ctx, id)
	return SharedMCPSignIn{URL: page}, err
}

// FinishSharedMCPSignIn ends a sign-in with the address the browser ended on,
// for a server of a computer that browser can't reach.
func (a *App) FinishSharedMCPSignIn(id, redirectURL string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	return a.sharedServers().signIns.Finish(ctx, id, redirectURL)
}

// SignOutSharedMCPServer forgets a server's sign-in, for every agent.
func (a *App) SignOutSharedMCPServer(id string) error {
	s := a.sharedServers()
	s.signIns.Cancel(id)
	if _, err := s.store.Get(id); err != nil {
		return err
	}
	defer a.emit(eventSharedMCPChanged)
	if err := s.store.SignOut(id); err != nil {
		return err
	}
	return s.store.SignInEnded(id, sharedmcp.StatusNeedsAuth, "")
}

// sharedSignInEnded keeps how a sign-in went with the server. A page waits for
// its time to move, so that is for every ending.
func (a *App) sharedSignInEnded(id string, err error) {
	s := a.sharedServers()
	if err != nil {
		_ = s.store.SignInEnded(id, sharedmcp.StatusNeedsAuth, err.Error())
		a.emit(eventSharedMCPChanged)
		return
	}
	_ = s.store.SignInEnded(id, sharedmcp.StatusUnknown, "")
	// One under way was asked without it.
	_, _ = a.beginCheck(id, true)
}

// SharedMCPAgents are the agents on this computer that can be given them.
func (a *App) SharedMCPAgents() ([]SharedMCPAgent, error) {
	out := []SharedMCPAgent{}
	for _, ad := range agentcli.All() {
		if _, here := ad.Available(); here && agentcli.TakesAppTools(ad) && !a.isProviderDisabled(ad.ID()) {
			out = append(out, SharedMCPAgent{AdapterID: ad.ID(), Name: ad.Name(), Terminal: core.TakesMCPServers(ad)})
		}
	}
	return out, nil
}
