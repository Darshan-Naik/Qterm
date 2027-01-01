package claude

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/fsx"
	"qterm/internal/shellenv"
)

// More than one Claude account: each is a folder of its own that
// CLAUDE_CONFIG_DIR names, and its login (in the keychain on a Mac) goes with the
// folder's path. Setup and conversations are shared with ~/.claude.
//
// Not shared, and why it matters: .credentials.json and .claude.json hold the
// login; policy-limits* and remote-settings* are what the account's company
// allows, and must not reach another account or be dodged by it.

// Accounts implements core.AccountKeeper.
func (adapter) Accounts() core.AccountHome {
	return core.AccountHome{
		Own: filepath.Join(core.UserHomeDir(), ".claude"),
		Env: func(dir string) core.EnvChange {
			return core.EnvChange{
				Set: map[string]string{"CLAUDE_CONFIG_DIR": dir},
				// Each goes before the account's own login.
				Unset: []string{
					"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN",
					"CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY",
				},
			}
		},
		Shared: []string{
			"CLAUDE.md", "settings.json", "settings.local.json", "keybindings.json",
			"skills/", "agents/", "commands/", "rules/", "output-styles/", "hooks/", "workflows/", "history.jsonl",
		},
		Made:  []string{"projects", "plugins", "file-history", "paste-cache", "plans", "todos", "tasks", "shell-snapshots"},
		Sync:  syncUserJSON,
		Login: login,
	}
}

func login(ctx context.Context, dir string) (core.AccountLogin, error) {
	bin, ok := resolveBinary()
	if !ok {
		return core.AccountLogin{}, errors.New("not installed")
	}
	home := core.UserHomeDir()
	cmd := exec.CommandContext(ctx, bin, "auth", "status")
	cmd.Dir, cmd.Env = home, shellenv.Env(home)
	if dir != "" {
		cmd.Env = adapter{}.Accounts().Env(dir).Apply(cmd.Env)
	}
	// Signed out, it says so and exits with an error.
	out, err := cmd.Output()
	var said struct {
		LoggedIn bool   `json:"loggedIn"`
		Email    string `json:"email"`
		Org      string `json:"orgName"`
		Plan     string `json:"subscriptionType"`
	}
	if jsonErr := json.Unmarshal(out, &said); jsonErr != nil {
		if err == nil {
			err = jsonErr
		}
		return core.AccountLogin{}, err
	}
	return core.AccountLogin{SignedIn: said.LoggedIn, Email: said.Email, Org: said.Org, Plan: said.Plan}, nil
}

// ── What the user set up in ~/.claude.json ──────────────────────────────────
//
// It sits in one file with the login and a great deal the CLI keeps for itself,
// so it is copied over: whatever changed there since the last time. What was
// changed from within the account stays.

// startedKeys spare an account the CLI's first-run questions.
var startedKeys = []string{"hasCompletedOnboarding", "lastOnboardingVersion", "installMethod", "autoUpdates", "autoUpdatesProtectedForNative"}

// projectKeys are what the user decided about a project.
var projectKeys = []string{
	"hasTrustDialogAccepted", "allowedTools", "mcpServers", "mcpContextUris",
	"enabledMcpjsonServers", "disabledMcpjsonServers", "disabledMcpServers",
	"hasClaudeMdExternalIncludesApproved", "hasClaudeMdExternalIncludesWarningShown",
}

const (
	userJSONName = ".claude.json"
	// broughtName keeps what was copied the last time.
	broughtName = ".qterm-brought.json"
)

func syncUserJSON(dir string) error {
	own := core.ReadJSONExact(userMCPJSON())
	if own == nil {
		return nil
	}
	path, broughtPath := filepath.Join(dir, userJSONName), filepath.Join(dir, broughtName)
	// A chat on this account that is running writes the file too.
	unlock, ok := lockUserJSON(path)
	if !ok {
		return nil // it is brought over the next time
	}
	defer unlock()

	before := core.ReadJSONExact(broughtPath)
	brought := map[string]any{"mcpServers": object(own["mcpServers"]), "projects": projectSetup(own)}
	account := core.ReadJSONExact(path)
	if account == nil {
		if _, err := os.Stat(path); err == nil {
			return nil // unreadable: the CLI's to sort out, not to be lost
		}
		account = map[string]any{}
	}
	changed := false
	for _, key := range startedKeys {
		if v, set := own[key]; set && account[key] == nil {
			account[key], changed = v, true
		}
	}
	changed = bring(account, "mcpServers", object(before["mcpServers"]), object(brought["mcpServers"])) || changed
	was, now := object(before["projects"]), object(brought["projects"])
	projects := object(account["projects"])
	for path := range union(was, now) {
		if bring(projects, path, object(was[path]), object(now[path])) {
			account["projects"], changed = projects, true
		}
	}
	if changed {
		if err := writeJSON(path, account); err != nil {
			return err
		}
	}
	if reflect.DeepEqual(before, brought) {
		return nil
	}
	return writeJSON(broughtPath, brought)
}

// projectSetup is what the user decided about each project, without what the CLI
// notes there for itself.
func projectSetup(own map[string]any) map[string]any {
	out := map[string]any{}
	for path, v := range object(own["projects"]) {
		project, kept := object(v), map[string]any{}
		for _, key := range projectKeys {
			if value, set := project[key]; set && !isNothing(value) {
				kept[key] = value
			}
		}
		if len(kept) > 0 {
			out[path] = kept
		}
	}
	return out
}

// bring carries over each entry of one of the account's objects that changed
// between was and now, and reports whether any did.
func bring(account map[string]any, name string, was, now map[string]any) bool {
	into := object(account[name])
	changed := false
	for key := range union(was, now) {
		if reflect.DeepEqual(was[key], now[key]) || reflect.DeepEqual(into[key], now[key]) {
			continue
		}
		if value, set := now[key]; set {
			into[key] = value
		} else {
			delete(into, key)
		}
		changed = true
	}
	if changed {
		account[name] = into
	}
	return changed
}

func object(v any) map[string]any {
	if m, ok := v.(map[string]any); ok {
		return m
	}
	return map[string]any{}
}

func union(a, b map[string]any) map[string]struct{} {
	out := make(map[string]struct{}, len(a)+len(b))
	for k := range a {
		out[k] = struct{}{}
	}
	for k := range b {
		out[k] = struct{}{}
	}
	return out
}

func isNothing(v any) bool {
	switch v := v.(type) {
	case nil:
		return true
	case bool:
		return !v
	case []any:
		return len(v) == 0
	case map[string]any:
		return len(v) == 0
	}
	return false
}

func writeJSON(path string, doc map[string]any) error {
	b, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(path, b, 0o600)
}

const (
	lockWait  = time.Second
	lockStale = 10 * time.Second
)

// lockUserJSON takes the lock the CLI itself writes the file under: a folder
// beside it.
func lockUserJSON(path string) (unlock func(), ok bool) {
	lock := path + ".lock"
	for deadline := time.Now().Add(lockWait); ; time.Sleep(50 * time.Millisecond) {
		if os.Mkdir(lock, 0o700) == nil {
			return func() { _ = os.Remove(lock) }, true
		}
		if st, err := os.Stat(lock); err == nil && time.Since(st.ModTime()) > lockStale {
			_ = os.Remove(lock)
			continue
		}
		if time.Now().After(deadline) {
			return nil, false
		}
	}
}
