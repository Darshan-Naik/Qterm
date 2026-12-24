package grok

import "qterm/internal/agentcli/core"

func (adapter) About() core.About {
	return core.About{
		Description:   "xAI's coding agent CLI, with chat and session resume.",
		Homepage:      "https://x.ai",
		Featured:      true,
		SignInCommand: "grok login",
		MemoryFile:    "~/.grok/AGENTS.md",
	}
}

// Auth implements core.AuthChecker.
func (adapter) Auth(env core.Env) core.Auth {
	return core.AuthSpec{
		Files:   []string{grokHome() + "/auth.json"},
		EnvKeys: []string{"XAI_API_KEY"},
	}.Check(env)
}

func mcpServers() core.TOMLMCP {
	return core.TOMLMCP{
		MCPFiles:   core.MCPFiles{Global: configToml(), Project: ".grok/config.toml"},
		HeadersKey: "headers",
	}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers() }

// ListProjectTools lists a project's own skills.
func (adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	return core.SkillStore{ProjectDirs: []string{".grok/skills"}}.ListProject(projectPath), nil
}
