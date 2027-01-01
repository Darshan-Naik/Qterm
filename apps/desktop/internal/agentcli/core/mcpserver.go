package core

import (
	"fmt"
	"path/filepath"
	"strings"
)

// Where an agent keeps an MCP server.
const (
	MCPScopeUser    = "user"
	MCPScopeProject = "project"
	MCPScopeLocal   = "local" // this project, for this user only
)

// MCPServer describes how to start or reach an MCP server.
type MCPServer struct {
	Type    string            `json:"type"` // stdio | http | sse
	Command string            `json:"command,omitempty"`
	Args    []string          `json:"args,omitempty"`
	Env     map[string]string `json:"env,omitempty"`
	URL     string            `json:"url,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
	// ClientID and ClientSecret are what a shared server's sign-in uses where
	// the app can't register itself. No agent's own configuration has them.
	ClientID     string `json:"clientId,omitempty"`
	ClientSecret string `json:"clientSecret,omitempty"`
}

// NamedMCPServer is a server under the name an agent is to know it by.
type NamedMCPServer struct {
	Name string
	MCPServer
}

// MCPEdit adds a server, or changes the one named by PreviousName.
type MCPEdit struct {
	Name          string
	Scope         string
	Server        MCPServer
	PreviousName  string
	PreviousScope string
	ProjectPath   string
}

// MCPManager lists, adds, changes and removes MCP servers in one agent's own
// configuration.
type MCPManager interface {
	// MCPScopes are the places a server can be kept, the usual one first.
	MCPScopes() []string
	List() []ToolItem
	ListProject(projectPath string) []ToolItem
	SaveMCP(edit MCPEdit) error
	RemoveMCP(name, scope, projectPath string) error
}

// MCPKeeper is implemented by adapters whose MCP servers the app can manage.
type MCPKeeper interface {
	MCP() MCPManager
}

// MCPFiles are the configuration files an agent keeps servers in.
type MCPFiles struct {
	Global  string // may start with ~/
	Project string // relative to the project; empty when servers are only global
}

// MCPScopes implements MCPManager.
func (f MCPFiles) MCPScopes() []string {
	if f.Project == "" {
		return []string{MCPScopeUser}
	}
	return []string{MCPScopeUser, MCPScopeProject}
}

func (f MCPFiles) path(scope, projectPath string) (string, error) {
	if NormalizeMCPScope(scope) == MCPScopeUser {
		return ExpandHome(f.Global), nil
	}
	if f.Project == "" {
		return "", fmt.Errorf("This agent only keeps MCP servers globally.")
	}
	if strings.TrimSpace(projectPath) == "" {
		return "", fmt.Errorf("No project is open.")
	}
	return filepath.Join(projectPath, f.Project), nil
}

// ends resolves an edit to where the server goes and where it comes from
// ("" for a new one).
func (f MCPFiles) ends(edit MCPEdit) (to, from string, err error) {
	if to, err = f.path(edit.Scope, edit.ProjectPath); err != nil || edit.PreviousName == "" {
		return to, "", err
	}
	from, err = f.path(edit.PreviousScope, edit.ProjectPath)
	return to, from, err
}

// CheckMCPEdit tidies an edit's names and refuses one that can't be written.
func CheckMCPEdit(edit MCPEdit) (MCPEdit, error) {
	edit.Name = strings.TrimSpace(edit.Name)
	edit.PreviousName = strings.TrimSpace(edit.PreviousName)
	if edit.Name == "" {
		return edit, fmt.Errorf("Give the server a name.")
	}
	if err := GuardQtermSystem(edit.Name); err != nil {
		return edit, err
	}
	return edit, edit.Server.Validate()
}

// CheckMCPName is CheckMCPEdit for a server being removed.
func CheckMCPName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", fmt.Errorf("Missing server name.")
	}
	return name, GuardQtermSystem(name)
}

// AsMCPManager returns the MCP surface when the adapter has one.
func AsMCPManager(a Adapter) (MCPManager, bool) {
	k, ok := a.(MCPKeeper)
	if !ok {
		return nil, false
	}
	m := k.MCP()
	return m, m != nil
}

// NormalizeMCPScope maps anything unknown to the user's own configuration.
func NormalizeMCPScope(scope string) string {
	switch s := strings.ToLower(strings.TrimSpace(scope)); s {
	case MCPScopeProject, MCPScopeLocal:
		return s
	}
	return MCPScopeUser
}

// Remote reports whether the server is reached over the network.
func (s MCPServer) Remote() bool { return s.Type == "http" || s.Type == "sse" }

// Summary is the one line a server is listed with. Arguments stay out: they
// may hold keys.
func (s MCPServer) Summary() string {
	switch {
	case s.Remote() && s.URL != "":
		return s.Type + " · " + s.URL
	case s.Command != "" && len(s.Args) > 0:
		return s.Command + " …"
	default:
		return s.Command
	}
}

// Validate says what is missing before a server is written anywhere.
func (s MCPServer) Validate() error {
	if s.Remote() {
		if strings.TrimSpace(s.URL) == "" {
			return fmt.Errorf("The server needs an address.")
		}
		return nil
	}
	if strings.TrimSpace(s.Command) == "" {
		return fmt.Errorf("The server needs a command.")
	}
	return nil
}
