package claude

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
)

const mcpCommandTimeout = 60 * time.Second

// mcpServers manages Claude Code's MCP servers. They are read from its
// configuration files and changed through `claude mcp`, which owns
// ~/.claude.json and may be writing it at the same moment.
type mcpServers struct{}

func (mcpServers) MCPScopes() []string {
	return []string{core.MCPScopeUser, core.MCPScopeProject, core.MCPScopeLocal}
}

func (mcpServers) userStore() core.JSONMCP {
	return core.JSONMCP{MCPFiles: core.MCPFiles{Global: userMCPJSON(), Project: ".mcp.json"}, Shape: core.MCPShapeServers}
}

func (m mcpServers) List() []core.ToolItem { return m.userStore().List() }

// ListProject lists the servers the project shares (.mcp.json) and the ones
// kept for it on this machine only.
func (m mcpServers) ListProject(projectPath string) []core.ToolItem {
	out := m.userStore().ListProject(projectPath)
	projects, _ := core.ReadJSONObject(userMCPJSON())["projects"].(map[string]any)
	project, _ := projects[projectPath].(map[string]any)
	return append(out, localServers(project)...)
}

// PortMCP implements core.MCPPorter.
func (m mcpServers) PortMCP(name string) (core.MCPServer, bool) { return m.userStore().PortMCP(name) }

func localServers(project map[string]any) []core.ToolItem {
	raw, err := json.Marshal(project["mcpServers"])
	if err != nil {
		return nil
	}
	var servers map[string]core.MCPServer
	if json.Unmarshal(raw, &servers) != nil {
		return nil
	}
	out := make([]core.ToolItem, 0, len(servers))
	for name, server := range servers {
		if server.Type == "" {
			server.Type = "stdio"
			if server.URL != "" {
				server.Type = "http"
			}
		}
		out = append(out, core.ToolItem{
			ID: name, Name: name, Kind: core.ToolKindMCP, Source: userMCPJSON(), Enabled: true,
			Scope: core.MCPScopeLocal, Description: server.Summary(), System: core.IsQtermToolID(name), MCP: &server,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func (m mcpServers) find(name, scope, projectPath string) (core.MCPServer, bool) {
	items := m.List()
	if core.NormalizeMCPScope(scope) != core.MCPScopeUser {
		items = m.ListProject(projectPath)
	}
	for _, it := range items {
		if it.Name == name && it.MCP != nil && it.Scope == core.NormalizeMCPScope(scope) {
			return *it.MCP, true
		}
	}
	return core.MCPServer{}, false
}

// SaveMCP adds the server, first taking out the one it replaces: the CLI
// refuses a name it already has. If adding fails the old one is put back.
func (m mcpServers) SaveMCP(edit core.MCPEdit) error {
	edit, err := core.CheckMCPEdit(edit)
	if err != nil {
		return err
	}
	previous := edit.PreviousName
	var old core.MCPServer
	replaced := false
	if previous != "" {
		if old, replaced = m.find(previous, edit.PreviousScope, edit.ProjectPath); replaced {
			if err := m.RemoveMCP(previous, edit.PreviousScope, edit.ProjectPath); err != nil {
				return err
			}
		}
	}
	err = m.add(edit.Name, edit.Scope, edit.ProjectPath, edit.Server)
	if err != nil && replaced {
		_ = m.add(previous, edit.PreviousScope, edit.ProjectPath, old)
	}
	return err
}

func (m mcpServers) add(name, scope, projectPath string, server core.MCPServer) error {
	if server.Type == "" {
		server.Type = "stdio"
	}
	b, err := json.Marshal(server)
	if err != nil {
		return err
	}
	return m.run(scope, projectPath, "add-json", name, string(b))
}

func (m mcpServers) RemoveMCP(name, scope, projectPath string) error {
	name, err := core.CheckMCPName(name)
	if err != nil {
		return err
	}
	return m.run(scope, projectPath, "remove", name)
}

func (mcpServers) run(scope, projectPath, action string, args ...string) error {
	bin, err := core.FirstBinary("claude")
	if err != nil {
		return err
	}
	scope = core.NormalizeMCPScope(scope)
	dir := ""
	if scope != core.MCPScopeUser {
		if dir = strings.TrimSpace(projectPath); dir == "" {
			return fmt.Errorf("No project is open.")
		}
		if _, err := os.Stat(dir); err != nil {
			return err
		}
	}
	// `--` ends the options, so a server's own flags aren't read as the CLI's.
	cliArgs := append([]string{"mcp", action, "--scope", scope, "--"}, args...)
	_, err = core.RunCLIIn(dir, mcpCommandTimeout, bin, cliArgs...)
	return err
}

// MCPOption implements core.MCPTaker. With "=" the flag takes this one file;
// without, it takes every word that follows it.
func (adapter) MCPOption(servers []core.NamedMCPServer) core.MCPOption {
	byName := map[string]any{}
	for _, s := range servers {
		byName[s.Name] = map[string]any{"type": "stdio", "command": s.Command, "args": s.Args, "env": s.Env}
	}
	file, _ := json.Marshal(map[string]any{"mcpServers": byName})
	return core.MCPOption{Flag: "--mcp-config=", File: string(file)}
}
