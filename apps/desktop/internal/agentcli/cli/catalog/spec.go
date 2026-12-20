// Package catalog holds the agent CLIs the app drives without an adapter of
// their own: each is described by a Spec (its binary, how it speaks ACP or
// another chat protocol, where it keeps skills and MCP servers) and served
// by one generic adapter.
package catalog

import (
	"path/filepath"

	"qterm/internal/agentcli/core"
)

// Spec describes one catalog agent CLI.
type Spec struct {
	ID          string
	Name        string
	Description string
	// Icon names the mark drawn for it, when that isn't its id.
	Icon     string
	Featured bool
	Homepage string
	// Bin is the binary the terminal view runs; Aliases are other names it
	// installs as.
	Bin     string
	Aliases []string
	// TUIArgs start the interactive terminal UI.
	TUIArgs []string
	// FallbackPath is where its installer puts the binary when PATH misses it.
	FallbackPath func() string
	// InstallCommand installs the CLI, run in a terminal the user watches.
	InstallCommand string
	NpmPackage     string
	MiseTool       string
	// ACP is set when the CLI has an Agent Client Protocol server.
	ACP *ACPSpec
	// Chat is a chat provider for a CLI that speaks some other protocol.
	Chat func() core.ChatProvider
	// SignInCommand signs in when a chat needs it; Bin when empty.
	SignInCommand string
	// Items is where the CLI keeps skills and MCP servers.
	Items *ItemsSpec
}

// ACPSpec is how to start a CLI's ACP server.
type ACPSpec struct {
	// Bin overrides Spec.Bin when the server is a different binary.
	Bin  string
	Args []string
	Env  map[string]string
	// Modes maps app permission modes to the agent's own mode ids, over the
	// usual names.
	Modes          map[string][]string
	Steers         bool
	HiddenCommands []string
}

// ItemsSpec is where a CLI keeps skills and MCP servers.
type ItemsSpec struct {
	// GlobalSkillsDirs are absolute user skill folders.
	GlobalSkillsDirs []string
	// ProjectSkillsDirs are relative to the project, searched with the shared
	// .agents/skills and .agent/skills.
	ProjectSkillsDirs []string
	MCP               *MCPSpec
}

// MCPSpec is the JSON file a CLI reads its MCP servers from.
type MCPSpec struct {
	Shape      string // core.MCPShapeServers | core.MCPShapeMCP
	GlobalFile string
	// ProjectFile is relative to the project; empty when servers are global only.
	ProjectFile string
}

func home(parts ...string) string {
	return filepath.Join(append([]string{core.UserHomeDir()}, parts...)...)
}

// skills is the usual ItemsSpec: user skills under dir/skills, optional
// project skills and an MCP file.
func skills(global string, project string, mcp *MCPSpec) *ItemsSpec {
	it := &ItemsSpec{GlobalSkillsDirs: []string{global}, MCP: mcp}
	if project != "" {
		it.ProjectSkillsDirs = []string{project}
	}
	return it
}

func mcpServers(global, project string) *MCPSpec {
	return &MCPSpec{Shape: core.MCPShapeServers, GlobalFile: global, ProjectFile: project}
}
