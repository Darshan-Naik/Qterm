package agentcli

import (
	"fmt"

	"qterm/internal/agentcli/core"
)

// MCP server types, for the app's bindings.
type (
	MCPServer = core.MCPServer
	MCPEdit   = core.MCPEdit
)

func mcpManager(id string) (core.MCPManager, error) {
	a, ok := Find(id)
	if !ok {
		return nil, fmt.Errorf("unknown agent CLI %q", id)
	}
	m, ok := core.AsMCPManager(a)
	if !ok {
		return nil, fmt.Errorf("%s keeps no MCP servers the app can change.", a.Name())
	}
	return m, nil
}

// SaveMCP adds or changes an MCP server in an agent's own configuration.
func SaveMCP(id string, edit core.MCPEdit) error {
	m, err := mcpManager(id)
	if err != nil {
		return err
	}
	return m.SaveMCP(edit)
}

// RemoveMCP takes an MCP server out of an agent's own configuration.
func RemoveMCP(id, name, scope, projectPath string) error {
	m, err := mcpManager(id)
	if err != nil {
		return err
	}
	return m.RemoveMCP(name, scope, projectPath)
}

// ReportsMCPStatus: whether the CLI has a command that lists its MCP servers
// and how each is doing. The rest would take one for a prompt.
func ReportsMCPStatus(id string) bool {
	caps, err := GetToolsCaps(id)
	return err == nil && caps.MCPStatus
}
