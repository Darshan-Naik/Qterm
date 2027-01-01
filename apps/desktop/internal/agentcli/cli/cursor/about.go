package cursor

import "qterm/internal/agentcli/core"

func (adapter) About() core.About {
	return core.About{
		Description:    "Cursor Agent CLI with chat and session resume.",
		Homepage:       "https://cursor.com",
		Featured:       true,
		SignInCommand:  "cursor-agent login",
		SignOutCommand: "cursor-agent logout",
		MemoryFile:     "~/.cursor/AGENTS.md",
	}
}

// Auth implements core.AuthChecker.
func (adapter) Auth(env core.Env) core.Auth {
	return core.AuthSpec{
		JSONFiles: []string{"~/.cursor/auth.json", "~/.config/cursor/auth.json"},
		EnvKeys:   []string{"CURSOR_API_KEY"},
		Keychain:  []string{"cursor-access-token"},
	}.Check(env)
}

func mcpServers() core.JSONMCP {
	return core.JSONMCP{
		MCPFiles: core.MCPFiles{Global: "~/.cursor/mcp.json", Project: ".cursor/mcp.json"},
		Shape:    core.MCPShapeServers,
	}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers() }

func skills() core.SkillStore {
	return core.SkillStore{
		GlobalDirs:  []string{"~/.cursor/skills", "~/.agents/skills"},
		ProjectDirs: []string{".cursor/skills"},
	}
}

// ListProjectTools lists a project's own skills.
func (adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	return skills().ListProject(projectPath), nil
}
