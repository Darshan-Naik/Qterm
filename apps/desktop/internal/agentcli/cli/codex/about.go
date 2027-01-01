package codex

import (
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

func (adapter) About() core.About {
	return core.About{
		Description:    "OpenAI Codex CLI with chat and session resume.",
		Homepage:       "https://developers.openai.com/codex/cli",
		Featured:       true,
		Essential:      true,
		SignInCommand:  signInCommand,
		SignOutCommand: "codex logout",
		// Its usual one waits for the browser on a port of its own computer.
		SignInAwayCommand: signInCommand + " --device-auth",
		MemoryFile:        "~/.codex/AGENTS.md",
	}
}

// Auth implements core.AuthChecker. A login leaves tokens in auth.json; an
// API key may sit there too, or in the environment.
func (adapter) Auth(env core.Env) core.Auth {
	doc := core.ReadJSONObject(filepath.Join(home(), "auth.json"))
	if tokens, _ := doc["tokens"].(map[string]any); hasText(tokens["access_token"]) {
		return core.Auth{Status: core.AuthConnected}
	}
	if hasText(doc["OPENAI_API_KEY"]) {
		return core.Auth{Status: core.AuthConnected, Detail: "API key"}
	}
	if a, ok := core.APIKeyAuth(env, "OPENAI_API_KEY"); ok {
		return a
	}
	return core.Auth{Status: core.AuthNotSignedIn}
}

func hasText(v any) bool {
	s, _ := v.(string)
	return strings.TrimSpace(s) != ""
}

func mcpServers() core.TOMLMCP {
	return core.TOMLMCP{
		MCPFiles:   core.MCPFiles{Global: configToml(), Project: ".codex/config.toml"},
		HeadersKey: "http_headers",
	}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers() }

// ListProjectTools lists a project's own skills.
func (adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	return core.SkillStore{}.ListProject(projectPath), nil
}
