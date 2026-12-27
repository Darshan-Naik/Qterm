// Package catalog adds agent CLIs that need no integration of their own: each
// is one entry in the table (table.go), read by one adapter. An agent that
// needs hooks, plugins or its own history gets a package beside this one
// instead.
package catalog

import (
	"regexp"

	"qterm/internal/agentcli/core"
)

// Spec is everything the app knows about one agent CLI. Paths may start
// with ~/.
type Spec struct {
	ID          string
	Name        string
	Description string
	Homepage    string
	Featured    bool

	// Bins are the names its binary goes by, the usual one first.
	Bins []string
	// Version is what its `--version` prints, for a name that other tools go
	// by too: one that says anything else isn't it.
	Version *regexp.Regexp
	// FallbackPath is where its installer leaves it when PATH misses it.
	FallbackPath string
	// Args start its terminal interface; none for a bare command.
	Args []string
	// InstructionsFlag adds text to its system prompt from the command line;
	// empty when it has none.
	InstructionsFlag string
	// Install is the shell command that installs it, empty when the vendor
	// has only a download page.
	Install string
	// Npm is the package it is published as, for update checks.
	Npm string
	// SignIn signs the user in, in a terminal; the bare command when empty.
	SignIn string

	// ACP is set for agents that speak the Agent Client Protocol. Chat is for
	// the ones with a protocol of their own.
	ACP  *ACP
	Chat func() core.ChatProvider

	// Auth says where credentials are left; CheckAuth is for the ones that
	// need more than looking.
	Auth      core.AuthSpec
	CheckAuth func(env core.Env) core.Auth

	// Memory is the standing-notes file it reads in every project.
	Memory string
	Skills core.SkillStore
	MCP    *core.JSONMCP
}

// ACP starts an agent's Agent Client Protocol server.
type ACP struct {
	// Bin is set when the server isn't the command the terminal runs.
	Bin  string
	Args []string
	Env  map[string]string
	// EnvFor is more of it, that depends on the folder it is started in.
	EnvFor func(cwd string) map[string]string
	// Modes are the agent's names for permission modes where they differ from
	// defaultModes.
	Modes map[string][]string
}

func skillsIn(global string, project ...string) core.SkillStore {
	return core.SkillStore{GlobalDirs: []string{global}, ProjectDirs: project}
}

func mcpIn(shape core.MCPShape, global, project string) *core.JSONMCP {
	return &core.JSONMCP{MCPFiles: core.MCPFiles{Global: global, Project: project}, Shape: shape}
}
