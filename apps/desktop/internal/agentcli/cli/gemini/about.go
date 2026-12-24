package gemini

import "qterm/internal/agentcli/core"

func (adapter) About() core.About {
	return core.About{
		Description:   "Google's open-source agent CLI, with chat and session resume.",
		Homepage:      "https://github.com/google-gemini/gemini-cli",
		Featured:      true,
		SignInCommand: "gemini",
		MemoryFile:    "~/.gemini/GEMINI.md",
	}
}

// Auth implements core.AuthChecker.
func (adapter) Auth(env core.Env) core.Auth {
	return core.AuthSpec{
		Files:   []string{"~/.gemini/oauth_creds.json"},
		EnvKeys: []string{"GEMINI_API_KEY", "GOOGLE_API_KEY"},
	}.Check(env)
}

func mcpServers() core.JSONMCP {
	return core.JSONMCP{
		MCPFiles: core.MCPFiles{Global: "~/.gemini/settings.json", Project: ".gemini/settings.json"},
		Shape:    core.MCPShapeServers,
	}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers() }

// ListProjectTools lists a project's own skills.
func (adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	return core.SkillStore{ProjectDirs: []string{".gemini/skills"}}.ListProject(projectPath), nil
}
