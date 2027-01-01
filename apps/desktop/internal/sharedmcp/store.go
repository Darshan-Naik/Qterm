// Package sharedmcp keeps the MCP servers the user added once for every agent,
// and is what an agent reaches them through. No agent is given the real server:
// it is given one that runs this app's own binary (RunCommand), so an address,
// a key or a sign-in stays in the files here.
package sharedmcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
	"qterm/internal/fsx"
)

// How a server was when it was last asked.
const (
	StatusUnknown   = "unknown"
	StatusConnected = "connected"
	StatusNeedsAuth = "needs-auth"
	StatusFailed    = "failed"
)

var (
	errGone = errors.New("That server isn’t shared in Qterm any more.")
	errBusy = errors.New("Another Qterm process is busy with the shared MCP servers. Try again.")
)

// Server is one shared server. Its Config holds the real keys: what leaves the
// engine is made from it without them.
type Server struct {
	ID     string         `json:"id"`
	Name   string         `json:"name"`
	Config core.MCPServer `json:"config"`
	// OffFor are the agents it is switched off for.
	OffFor []string `json:"offFor,omitempty"`
	// OAuth: it asked for a sign-in.
	OAuth bool `json:"oauth,omitempty"`
	// ClientIssuer is who the user's own client id was first used with. It is
	// never shown to another.
	ClientIssuer string `json:"clientIssuer,omitempty"`
	Check        Check  `json:"check"`
}

// Tool is one a server offers.
type Tool struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// Check is how asking a server went.
type Check struct {
	Status string `json:"status"`
	Detail string `json:"detail,omitempty"`
	At     int64  `json:"at,omitempty"` // unix milliseconds
	Tools  []Tool `json:"tools,omitempty"`
}

// WireName is the name an agent gets the server under. It becomes part of its
// tools' names (mcp__<server>__<tool>), so it has no "__" of its own.
func (s Server) WireName() string { return WireName(s.Name) }

// WireName turns any name into one every agent takes.
func WireName(name string) string {
	var b strings.Builder
	last := '_' // leading ones go too
	for _, r := range strings.TrimSpace(name) {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-') {
			r = '_'
		}
		if r == '_' && last == '_' {
			continue
		}
		b.WriteRune(r)
		last = r
	}
	return strings.TrimRight(b.String(), "_")
}

// SameName reports whether two names would be one to an agent.
func SameName(a, b string) bool { return strings.EqualFold(WireName(a), WireName(b)) }

// Store keeps the servers in <data>/shared-mcp. The app and every running
// server's process use it at once, so each change is made under a file lock.
type Store struct{ dir string }

func Open(dataDir string) *Store { return &Store{dir: filepath.Join(dataDir, "shared-mcp")} }

func (s *Store) serversPath() string { return filepath.Join(s.dir, "servers.json") }

func (s *Store) authPath(id string) string { return filepath.Join(s.dir, "auth", id+".json") }

// List returns the servers in the order they were added.
func (s *Store) List() ([]Server, error) {
	var out []Server
	if err := readJSON(s.serversPath(), &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Store) Get(id string) (Server, error) {
	list, err := s.List()
	if err != nil {
		return Server{}, err
	}
	for _, server := range list {
		if server.ID == id {
			return server, nil
		}
	}
	return Server{}, errGone
}

// Save adds a server (id "") or changes one. A key sent with an empty value
// keeps the one it has: the page never had it to send back.
func (s *Store) Save(id, name string, config core.MCPServer) (Server, error) {
	name = strings.TrimSpace(name)
	if err := checkName(name); err != nil {
		return Server{}, err
	}
	config, err := tidied(config)
	if err != nil {
		return Server{}, err
	}
	var saved Server
	moved := false
	err = s.change(func(list []Server) ([]Server, error) {
		at := -1
		for i, other := range list {
			switch {
			case other.ID == id:
				at = i
			case SameName(other.Name, name):
				return nil, fmt.Errorf("There is already a shared server called %s.", other.Name)
			}
		}
		if id == "" {
			saved = Server{ID: uuid.NewString(), Name: name, Config: config, Check: Check{Status: StatusUnknown}}
			return append(list, saved), nil
		}
		if at < 0 {
			return nil, errGone
		}
		saved = list[at]
		was := saved.Config
		config.Env = keptValues(config.Env, was.Env)
		config.Headers = keptValues(config.Headers, was.Headers)
		moved = config.URL != was.URL
		if !moved && config.ClientID == "" {
			config.ClientID = was.ClientID
		}
		if config.ClientSecret == "" && config.ClientID == was.ClientID {
			config.ClientSecret = was.ClientSecret
		}
		if config.ClientID != was.ClientID || config.ClientSecret != was.ClientSecret {
			moved, saved.ClientIssuer = true, ""
		}
		if !reflect.DeepEqual(config, was) {
			saved.Check = Check{Status: StatusUnknown}
		}
		if moved {
			saved.OAuth = false
		}
		saved.Name, saved.Config = name, config
		list[at] = saved
		return list, nil
	})
	if err == nil && moved {
		// A sign-in is good for the address it was made with.
		err = s.SignOut(saved.ID)
	}
	return saved, err
}

// keptValues fills in the values a save left empty with what was there.
func keptValues(next, was map[string]string) map[string]string {
	for key, value := range next {
		if value == "" {
			next[key] = was[key]
		}
	}
	return next
}

func (s *Store) Remove(id string) error {
	if _, err := s.Get(id); err != nil {
		return err
	}
	if err := s.change(func(list []Server) ([]Server, error) {
		return slices.DeleteFunc(list, func(o Server) bool { return o.ID == id }), nil
	}); err != nil {
		return err
	}
	return s.SignOut(id)
}

// SetAgent switches a server on or off for one agent.
func (s *Store) SetAgent(id, adapterID string, on bool) error {
	return s.edit(id, func(server *Server) {
		server.OffFor = slices.DeleteFunc(server.OffFor, func(a string) bool { return a == adapterID })
		if !on {
			server.OffFor = append(server.OffFor, adapterID)
		}
	})
}

// Checked keeps how a check went, unless the server was changed meanwhile.
func (s *Store) Checked(was Server, check Check, oauth bool) error {
	return s.edit(was.ID, func(server *Server) {
		if reflect.DeepEqual(server.Config, was.Config) {
			server.Check, server.OAuth = check, oauth
		}
	})
}

// SignInEnded notes that a sign-in ended, and when: with what to say of one that
// didn't work.
func (s *Store) SignInEnded(id, status, detail string) error {
	return s.edit(id, func(server *Server) {
		server.OAuth = true
		server.Check = Check{Status: status, Detail: clip(hidden(detail, server.Config), 400), At: max(time.Now().UnixMilli(), server.Check.At+1)}
	})
}

func (s *Store) edit(id string, change func(*Server)) error {
	return s.change(func(list []Server) ([]Server, error) {
		for i := range list {
			if list[i].ID == id {
				change(&list[i])
				return list, nil
			}
		}
		return nil, errGone
	})
}

func (s *Store) change(change func([]Server) ([]Server, error)) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.locked(ctx, s.serversPath(), func() error {
		list, err := s.List()
		if err != nil {
			return err
		}
		if list, err = change(list); err != nil {
			return err
		}
		return writeJSON(s.serversPath(), list)
	})
}

// locked runs fn while no other process, nor another part of this one, is
// changing path.
func (s *Store) locked(ctx context.Context, path string, fn func() error) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	// Closing it gives the lock back.
	defer f.Close()
	for {
		err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if err == nil {
			return fn()
		}
		if !errors.Is(err, syscall.EWOULDBLOCK) && !errors.Is(err, syscall.EINTR) {
			return err
		}
		select {
		case <-ctx.Done():
			return errBusy
		case <-time.After(40 * time.Millisecond):
		}
	}
}

// readJSON leaves out as it is when there is no file. One that can't be read is
// an error, never an empty list: the next change would be written over it.
func readJSON(path string, out any) error {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if json.Unmarshal(b, out) != nil {
		// What is wrong with it may quote what is in it.
		return fmt.Errorf("%s can’t be read.", path)
	}
	return nil
}

func writeJSON(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(path, b, 0o600)
}

func checkName(name string) error {
	wire := WireName(name)
	switch {
	case name == "":
		return errors.New("Give the server a name.")
	case len([]rune(name)) > 60:
		return errors.New("That name is too long.")
	case wire == "":
		return errors.New("Give the server a name with letters or digits in it.")
	case core.IsQtermToolID(wire):
		return errors.New("That name is the app’s own. Pick another.")
	}
	return nil
}

// tidied is a config with only what its type uses, or why it can't be used.
func tidied(c core.MCPServer) (core.MCPServer, error) {
	c.Command, c.URL = strings.TrimSpace(c.Command), strings.TrimSpace(c.URL)
	c.ClientID, c.ClientSecret = strings.TrimSpace(c.ClientID), strings.TrimSpace(c.ClientSecret)
	switch c.Type {
	case "":
		if c.Type = "stdio"; c.URL != "" {
			c.Type = "http"
		}
	case "stdio", "http", "sse":
	case "streamable-http", "streamableHttp":
		c.Type = "http"
	default:
		return c, fmt.Errorf("A server is stdio, http or sse, not %q.", c.Type)
	}
	if err := c.Validate(); err != nil {
		return c, err
	}
	if !c.Remote() {
		c = core.MCPServer{Type: c.Type, Command: c.Command, Args: slices.Clone(c.Args), Env: trimmedKeys(c.Env)}
		if strings.ContainsRune(c.Command+strings.Join(c.Args, ""), 0) {
			return c, errors.New("The command can’t be run as it is written.")
		}
		for key, value := range c.Env {
			if key == "" || strings.ContainsAny(key, "=\x00") || strings.ContainsRune(value, 0) {
				return c, errors.New("An environment variable’s name isn’t valid.")
			}
		}
		return c, nil
	}
	c = core.MCPServer{Type: c.Type, URL: c.URL, Headers: trimmedKeys(c.Headers), ClientID: c.ClientID, ClientSecret: c.ClientSecret}
	u, err := url.Parse(c.URL)
	if err != nil || u.Scheme != "https" && u.Scheme != "http" || u.Hostname() == "" {
		return c, errors.New("The address has to start with https:// or http://.")
	}
	for key, value := range c.Headers {
		if !isToken(key) || strings.ContainsAny(value, "\r\n\x00") {
			return c, errors.New("A header isn’t valid.")
		}
	}
	return c, nil
}

func trimmedKeys(m map[string]string) map[string]string {
	if len(m) == 0 {
		return nil
	}
	out := make(map[string]string, len(m))
	for key, value := range m {
		out[strings.TrimSpace(key)] = value
	}
	return out
}

// isToken reports a name HTTP allows for a header.
func isToken(s string) bool {
	return s != "" && strings.IndexFunc(s, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("!#$%&'*+-.^_`|~", r))
	}) < 0
}
