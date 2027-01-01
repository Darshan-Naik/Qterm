package codex

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os/exec"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/shellenv"
)

// More than one Codex account: each is a folder of its own that CODEX_HOME
// names. Setup and conversations are shared with ~/.codex, its databases by
// CODEX_SQLITE_HOME: a database opened by way of a link gets a second log beside
// the link. auth.json is the account's alone, and is never copied: a refresh
// token works once, so two copies sign each other out.

// Accounts implements core.AccountKeeper.
func (adapter) Accounts() core.AccountHome {
	return core.AccountHome{
		Own: home(),
		Env: func(dir string) core.EnvChange {
			return core.EnvChange{
				Set:   map[string]string{"CODEX_HOME": dir, "CODEX_SQLITE_HOME": home()},
				Unset: []string{"CODEX_API_KEY", "CODEX_ACCESS_TOKEN"}, // each goes before the login
			}
		},
		Shared: []string{
			"config.toml", "AGENTS.md", "AGENTS.override.md", "hooks.json", ".hook-trust/",
			"skills/", "prompts/", "rules/", "agents/", "worktrees/", "history.jsonl", "session_index.jsonl",
		},
		// The locks guard what is shared.
		Made:  []string{"sessions", "archived_sessions", "plugins", "shell_snapshots", "thread-writer-locks", "mcp-oauth-locks"},
		Login: login,
	}
}

func login(ctx context.Context, dir string) (core.AccountLogin, error) {
	in := dir
	if in == "" {
		in = home()
	}
	doc := core.ReadJSONObject(filepath.Join(in, "auth.json"))
	if tokens, _ := doc["tokens"].(map[string]any); hasText(tokens["access_token"]) {
		token, _ := tokens["id_token"].(string)
		who := readIDToken(token)
		who.SignedIn = true
		return who, nil
	}
	if hasText(doc["OPENAI_API_KEY"]) {
		return core.AccountLogin{SignedIn: true, Plan: "API key"}, nil
	}
	// It may be in the keychain, where only the CLI looks.
	bin, ok := resolveBin()
	if !ok {
		return core.AccountLogin{}, errors.New("not installed")
	}
	cmd := exec.CommandContext(ctx, bin, "login", "status")
	cmd.Dir, cmd.Env = core.UserHomeDir(), shellenv.Env(core.UserHomeDir())
	if dir != "" {
		cmd.Env = adapter{}.Accounts().Env(dir).Apply(cmd.Env)
	}
	err := cmd.Run()
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) && ctx.Err() == nil {
		return core.AccountLogin{}, nil
	}
	return core.AccountLogin{SignedIn: err == nil}, err
}

// readIDToken reads who a login is from its id token. It is only shown, so its
// signature isn't checked.
func readIDToken(token string) core.AccountLogin {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return core.AccountLogin{}
	}
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	if err != nil {
		return core.AccountLogin{}
	}
	var claims struct {
		Email string `json:"email"`
		Auth  struct {
			Plan string `json:"chatgpt_plan_type"`
			Orgs []struct {
				Title     string `json:"title"`
				IsDefault bool   `json:"is_default"`
			} `json:"organizations"`
		} `json:"https://api.openai.com/auth"`
	}
	if json.Unmarshal(raw, &claims) != nil {
		return core.AccountLogin{}
	}
	who := core.AccountLogin{Email: claims.Email, Plan: claims.Auth.Plan}
	for _, org := range claims.Auth.Orgs {
		if org.IsDefault && org.Title != "Personal" {
			who.Org = org.Title
		}
	}
	return who
}
