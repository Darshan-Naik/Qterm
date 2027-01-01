package claude

import (
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

func (adapter) About() core.About {
	return core.About{
		Description:    "Anthropic Claude Code CLI with chat, resume, and session forking.",
		Homepage:       "https://claude.com/claude-code",
		Featured:       true,
		Essential:      true,
		SignInCommand:  "claude auth login",
		SignOutCommand: "claude auth logout",
		MemoryFile:     "~/.claude/CLAUDE.md",
	}
}

// Auth implements core.AuthChecker. The login is in a file on some machines
// and in the keychain on others; the account's email is kept apart from it.
func (adapter) Auth(env core.Env) core.Auth {
	signedIn := core.Auth{Status: core.AuthConnected}
	if account, _ := core.ReadJSONObject(userMCPJSON())["oauthAccount"].(map[string]any); account != nil {
		signedIn.Detail, _ = account["emailAddress"].(string)
	}
	creds := core.ReadJSONObject(filepath.Join(core.UserHomeDir(), ".claude", ".credentials.json"))
	oauth, _ := creds["claudeAiOauth"].(map[string]any)
	if token, _ := oauth["accessToken"].(string); strings.TrimSpace(token) != "" {
		return signedIn
	}
	if a, ok := core.APIKeyAuth(env, "ANTHROPIC_API_KEY"); ok {
		return a
	}
	if core.KeychainHas("Claude Code-credentials") {
		return signedIn
	}
	return core.Auth{Status: core.AuthNotSignedIn}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers{} }

// ListProjectTools lists a project's own skills.
func (adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	return core.SkillStore{ProjectDirs: []string{".claude/skills"}}.ListProject(projectPath), nil
}
