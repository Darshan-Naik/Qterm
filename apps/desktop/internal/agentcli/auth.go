package agentcli

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/shellenv"
)

// Whether each agent's CLI has credentials here. Every check is local: a
// file, an environment variable, a keychain item's existence (never its
// secret), or the CLI's own quick status command.

const (
	keychainTimeout = 1500 * time.Millisecond
	statusTimeout   = 3 * time.Second
)

var (
	signedOutRE = regexp.MustCompile(`(?i)not\s+(signed|logged)\s+in|signed\s+out|unauthenticated`)
	signedInAs  = regexp.MustCompile(`(?i)signed\s+in\s+as\s+([^\s(),]+)`)
)

func homePath(parts ...string) string {
	return filepath.Join(append([]string{core.UserHomeDir()}, parts...)...)
}

func nonEmptyFile(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir() && st.Size() > 0
}

func readJSONFile(path string) map[string]any {
	b, err := os.ReadFile(path)
	if err != nil || len(strings.TrimSpace(string(b))) == 0 {
		return nil
	}
	var m map[string]any
	if json.Unmarshal(b, &m) != nil {
		return nil
	}
	return m
}

func jsonRecord(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

func jsonString(v any) string {
	s, _ := v.(string)
	return strings.TrimSpace(s)
}

// anyEnv checks the login shell's environment too: a key exported in
// ~/.zshrc never reaches an app opened from the Dock.
func anyEnv(keys ...string) bool {
	for _, k := range keys {
		if strings.TrimSpace(os.Getenv(k)) != "" {
			return true
		}
	}
	for _, kv := range shellenv.Peek(core.UserHomeDir()) {
		name, val, ok := strings.Cut(kv, "=")
		if !ok || strings.TrimSpace(val) == "" {
			continue
		}
		for _, k := range keys {
			if name == k {
				return true
			}
		}
	}
	return false
}

func anyNonEmptyJSON(dir string) bool {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return false
	}
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".json") && nonEmptyFile(filepath.Join(dir, e.Name())) {
			return true
		}
	}
	return false
}

// hasKeychainItem asks whether a keychain item exists, without reading it,
// so macOS shows no password prompt.
func hasKeychainItem(service string) bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), keychainTimeout)
	defer cancel()
	return exec.CommandContext(ctx, "/usr/bin/security", "find-generic-password", "-s", service).Run() == nil
}

var (
	connected   = core.AuthStatus{Status: core.AuthConnected}
	apiKey      = core.AuthStatus{Status: core.AuthConnected, Detail: "API key"}
	signedOut   = core.AuthStatus{Status: core.AuthNotSignedIn}
	authUnknown = core.AuthStatus{Status: core.AuthUnknown}
)

func connectedAs(detail string) core.AuthStatus {
	return core.AuthStatus{Status: core.AuthConnected, Detail: detail}
}

// CheckAuth says whether the agent's CLI is signed in on this machine.
// Agents it knows nothing about are unknown.
func CheckAuth(id string) core.AuthStatus {
	core.EnsureUserPath()
	switch id {
	case "claude":
		email := jsonString(jsonRecord(readJSONFile(homePath(".claude.json"))["oauthAccount"])["emailAddress"])
		creds := readJSONFile(homePath(".claude", ".credentials.json"))
		if jsonString(jsonRecord(creds["claudeAiOauth"])["accessToken"]) != "" || hasKeychainItem("Claude Code-credentials") {
			return connectedAs(email)
		}
		if anyEnv("ANTHROPIC_API_KEY") {
			return apiKey
		}
		return signedOut
	case "codex":
		dir := strings.TrimSpace(os.Getenv("CODEX_HOME"))
		if dir == "" {
			dir = homePath(".codex")
		}
		auth := readJSONFile(filepath.Join(dir, "auth.json"))
		if jsonString(jsonRecord(auth["tokens"])["access_token"]) != "" {
			return connected
		}
		if jsonString(auth["OPENAI_API_KEY"]) != "" || anyEnv("OPENAI_API_KEY") {
			return apiKey
		}
		return signedOut
	case "agy":
		return agyAuth()
	case "cursor":
		for _, p := range []string{homePath(".cursor", "auth.json"), homePath(".config", "cursor", "auth.json")} {
			if len(readJSONFile(p)) > 0 {
				return connected
			}
		}
		if anyEnv("CURSOR_API_KEY") {
			return apiKey
		}
		if hasKeychainItem("cursor-access-token") {
			return connected
		}
		return signedOut
	case "gemini":
		if nonEmptyFile(homePath(".gemini", "oauth_creds.json")) {
			return connected
		}
		if anyEnv("GEMINI_API_KEY", "GOOGLE_API_KEY") {
			return apiKey
		}
		return signedOut
	case "grok":
		if nonEmptyFile(homePath(".grok", "auth.json")) {
			return connected
		}
		if anyEnv("XAI_API_KEY") {
			return apiKey
		}
		return signedOut
	case "copilot":
		cfg := readJSONFile(homePath(".copilot", "config.json"))
		user := jsonString(cfg["lastLoggedInUser"])
		if u := jsonRecord(cfg["lastLoggedInUser"]); user == "" && u != nil {
			user = jsonString(u["login"])
			if user == "" {
				user = jsonString(u["username"])
			}
		}
		if user != "" {
			return connectedAs(user)
		}
		if users, _ := cfg["logged_in_users"].([]any); len(users) > 0 {
			return connected
		}
		if anyEnv("GITHUB_TOKEN", "GH_TOKEN") {
			return connectedAs("Token")
		}
		return signedOut
	case "opencode", "opencode2":
		if len(readJSONFile(homePath(".local", "share", "opencode", "auth.json"))) > 0 ||
			nonEmptyFile(homePath(".local", "share", "opencode", "opencode.db")) {
			return connected
		}
		if anyEnv("OPENCODE_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY") {
			return apiKey
		}
		return signedOut
	case "kimi":
		if anyNonEmptyJSON(homePath(".kimi-code", "credentials")) {
			return connected
		}
		if anyEnv("KIMI_API_KEY") {
			return apiKey
		}
		return signedOut
	case "kiro":
		for _, p := range []string{homePath(".kiro", "auth.json"), homePath(".kiro", "credentials.json"), homePath(".kiro", "settings", "auth.json")} {
			if nonEmptyFile(p) {
				return connected
			}
		}
		if anyEnv("KIRO_API_KEY") {
			return apiKey
		}
		return signedOut
	case "pi":
		if len(readJSONFile(homePath(".pi", "agent", "auth.json"))) > 0 || nonEmptyFile(homePath(".pi", "agent", "settings.json")) {
			return connected
		}
		if anyEnv("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY") {
			return apiKey
		}
		return signedOut
	case "dsh":
		if anyEnv("DEEPSEEK_API_KEY") {
			return apiKey
		}
		for _, p := range []string{homePath(".dsh", "auth.json"), homePath(".dsh", "config.json"), homePath(".dsh", "credentials.json")} {
			if nonEmptyFile(p) {
				return connected
			}
		}
		return signedOut
	case "minimax-code":
		if anyEnv("MINIMAX_API_KEY") {
			return apiKey
		}
		return signedOut
	case "zcode":
		if anyEnv("ZAI_API_KEY") {
			return apiKey
		}
		if nonEmptyFile(homePath(".zcode", "cli", "config.json")) {
			return connected
		}
		return signedOut
	default:
		return authUnknown
	}
}

// agyAuth asks the CLI itself first: it keeps its token in the keychain on
// macOS rather than under ~/.gemini.
func agyAuth() core.AuthStatus {
	if path, ok := core.LookPath([]string{"agy", "antigravity"}); ok {
		ctx, cancel := context.WithTimeout(context.Background(), statusTimeout)
		out, err := exec.CommandContext(ctx, path, "login", "--status").CombinedOutput()
		timedOut := ctx.Err() == context.DeadlineExceeded
		cancel()
		text := strings.TrimSpace(string(out))
		switch {
		case err == nil && !signedOutRE.MatchString(text):
			if m := signedInAs.FindStringSubmatch(text); m != nil {
				return connectedAs(m[1])
			}
			return connected
		case signedOutRE.MatchString(text):
			return signedOut
		case timedOut:
			return authUnknown
		}
	}
	for _, p := range []string{
		homePath(".gemini", "antigravity-oauth-token"),
		homePath(".gemini", "antigravity-oauth-token-unified"),
		homePath(".gemini", "antigravity-cli", "oauth_creds.json"),
		homePath(".gemini", "oauth_creds.json"),
	} {
		if nonEmptyFile(p) {
			return connected
		}
	}
	if anyEnv("GEMINI_API_KEY") {
		return apiKey
	}
	return signedOut
}
