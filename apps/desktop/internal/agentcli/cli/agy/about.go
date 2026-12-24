package agy

import (
	"regexp"
	"time"

	"qterm/internal/agentcli/core"
)

const loginStatusTimeout = 3 * time.Second

func (a adapter) About() core.About {
	return core.About{
		Description:   "Google's Antigravity agent CLI, with native chat and session resume.",
		Homepage:      "https://antigravity.google",
		Featured:      true,
		Essential:     true,
		SignInCommand: a.SignInCommand(),
		MemoryFile:    "~/.gemini/GEMINI.md",
	}
}

var (
	signedOutRE = regexp.MustCompile(`(?i)not\s+(signed|logged)\s+in|signed\s+out|unauthenticated`)
	signedInRE  = regexp.MustCompile(`(?i)signed\s+in\s+as\s+([^\s(),]+)`)
)

// Auth implements core.AuthChecker. The token is in the system keychain under
// a name of the CLI's own, so the CLI is asked; its files are the fallback.
func (a adapter) Auth(env core.Env) core.Auth {
	if bin, ok := a.Available(); ok {
		out, err := core.RunCLI(loginStatusTimeout, bin, "login", "--status")
		if auth := parseLoginStatus(out, err == nil); auth.Status != core.AuthUnknown {
			return auth
		}
	}
	spec := core.AuthSpec{
		Files: []string{
			"~/.gemini/antigravity-oauth-token",
			"~/.gemini/antigravity-oauth-token-unified",
			"~/.gemini/antigravity-cli/oauth_creds.json",
		},
		EnvKeys: []string{"GEMINI_API_KEY"},
	}
	if auth := spec.Check(env); auth.Status == core.AuthConnected {
		return auth
	}
	return core.Auth{Status: core.AuthUnknown}
}

func parseLoginStatus(out string, ok bool) core.Auth {
	switch {
	case signedOutRE.MatchString(out):
		return core.Auth{Status: core.AuthNotSignedIn}
	case ok:
		auth := core.Auth{Status: core.AuthConnected}
		if m := signedInRE.FindStringSubmatch(out); m != nil {
			auth.Detail = m[1]
		}
		return auth
	}
	return core.Auth{Status: core.AuthUnknown}
}

func mcpServers() core.JSONMCP {
	return core.JSONMCP{
		MCPFiles: core.MCPFiles{Global: globalMCPConfig(), Project: ".agents/mcp_config.json"},
		Shape:    core.MCPShapeServers,
		URLKey:   "serverUrl",
	}
}

// MCP implements core.MCPKeeper.
func (adapter) MCP() core.MCPManager { return mcpServers() }
