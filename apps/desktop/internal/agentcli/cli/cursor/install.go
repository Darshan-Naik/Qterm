package cursor

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/jsonc"
)

// Cursor Agent takes neither a plugin nor MCP servers for one session, so all it
// has of Qterm is hooks in ~/.cursor/hooks.json (camelCase events, version: 1)
// that say what it is doing. What they run is in the app's own folder. Versions
// before 1.5.0 had a plugin and an MCP server there for every session.
// https://cursor.com/docs/hooks

type adapter struct{}

// New returns the Cursor Agent CLI adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string         { return "cursor" }
func (adapter) Name() string       { return "Cursor Agent" }
func (adapter) Binaries() []string { return []string{"cursor-agent", "agent"} }
func (a adapter) Available() (string, bool) {
	if path, ok := core.LookPath(a.Binaries()); ok {
		return path, true
	}
	fallback := filepath.Join(core.UserHomeDir(), ".local", "bin", "cursor-agent")
	if st, err := os.Stat(fallback); err == nil && !st.IsDir() && st.Mode()&0o111 != 0 {
		return fallback, true
	}
	return "", false
}
func (adapter) Installed() bool    { return pluginInstalled() }
func (adapter) PluginRoot() string { return pluginRoot() }

// SnapshotRoots: there are no copies to keep up with.
func (adapter) SnapshotRoots() []string { return nil }
func (adapter) RelayPath() string {
	return filepath.Join(pluginRoot(), "scripts", "relay.sh")
}
func (adapter) MapHook(raw map[string]any) []core.Intent {
	cwd := core.FirstString(raw, "cwd", "Cwd")
	if cwd == "" && raw != nil {
		if paths, ok := raw["workspacePaths"].([]any); ok && len(paths) > 0 {
			if s, ok := paths[0].(string); ok {
				cwd = s
			}
		}
	}
	return core.ParseHook(core.ParseInput{
		Source:    "cursor",
		Title:     "Cursor Agent",
		Event:     core.FirstString(raw, "hook_event_name", "hookEventName", "event", "name"),
		SessionID: core.FirstString(raw, "session_id", "sessionId", "conversationId", "conversation_id"),
		Cwd:       cwd,
		Raw:       raw,
	})
}

func (a adapter) Install(ctx core.InstallCtx) (core.InstallResult, error) {
	if err := core.RequireCLI(a); err != nil {
		return core.InstallResult{CLI: a.ID()}, err
	}
	return install(ctx)
}

func (adapter) Uninstall(core.InstallCtx) error {
	return uninstall()
}

func pluginRoot() string { return core.SessionPluginRoot("cursor") }

// everywhereRoot is where an earlier version's plugin was.
func everywhereRoot() string {
	return filepath.Join(core.UserHomeDir(), ".cursor", "plugins", "local", core.PluginName)
}

func userHooksJSON() string {
	return filepath.Join(core.UserHomeDir(), ".cursor", "hooks.json")
}

func userMCPJSON() string {
	return filepath.Join(core.UserHomeDir(), ".cursor", "mcp.json")
}

func permissionsJSON() string {
	return filepath.Join(core.UserHomeDir(), ".cursor", "permissions.json")
}

func install(ctx core.InstallCtx) (core.InstallResult, error) {
	root := pluginRoot()
	if err := os.MkdirAll(filepath.Join(root, "scripts"), 0o755); err != nil {
		return core.InstallResult{CLI: "cursor"}, err
	}
	relay := filepath.Join(root, "scripts", "relay.sh")
	if err := core.WritePluginRelay(relay, ctx.DataDir, ctx.Token, "cursor"); err != nil {
		return core.InstallResult{CLI: "cursor"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, "plugin.json"), map[string]any{
		"name":    core.PluginName,
		"version": core.Version,
	}); err != nil {
		return core.InstallResult{CLI: "cursor"}, err
	}
	if err := upsertUserHooks(hookCommand(relay)); err != nil {
		return core.InstallResult{CLI: "cursor"}, err
	}
	removeEverywhere()
	return core.InstallResult{
		CLI:       "cursor",
		Installed: true,
		Message:   "Cursor Agent sessions in Qterm show live status.",
	}, nil
}

// hookCommand runs the relay, or with Qterm gone still answers.
func hookCommand(relay string) string {
	q := core.ShellQuote(relay)
	return "/bin/sh -c " + core.ShellQuote("[ -r "+q+" ] && exec /bin/bash "+q+" cursor; cat >/dev/null; echo '{}'")
}

func uninstall() error {
	_ = stripUserHooks()
	removeEverywhere()
	return os.RemoveAll(pluginRoot())
}

func removeEverywhere() {
	_ = core.RemoveMCP(userMCPJSON())
	_ = removeQtermPermissions()
	_ = os.RemoveAll(everywhereRoot())
}

func pluginInstalled() bool {
	if _, err := os.Stat(filepath.Join(pluginRoot(), "plugin.json")); err != nil {
		return false
	}
	// Ours, and not those of a development build beside it.
	b, err := os.ReadFile(userHooksJSON())
	return err == nil && strings.Contains(string(b), filepath.Join(pluginRoot(), "scripts"))
}

func upsertUserHooks(command string) error {
	path := userHooksJSON()
	root := map[string]any{"version": 1}
	if err := jsonc.ReadFile(path, &root); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	root["version"] = 1
	hooks, _ := root["hooks"].(map[string]any)
	if hooks == nil {
		hooks = map[string]any{}
	}
	events := []string{
		"sessionStart", "sessionEnd", "beforeSubmitPrompt", "stop",
		"preToolUse", "postToolUse", "beforeShellExecution", "afterShellExecution",
	}
	for _, ev := range events {
		existing, _ := hooks[ev].([]any)
		cleaned := stripQtermCommands(existing)
		cleaned = append(cleaned, map[string]any{"command": command})
		hooks[ev] = cleaned
	}
	root["hooks"] = hooks
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return core.SaveUserJSON(path, root)
}

func stripUserHooks() error {
	path := userHooksJSON()
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return nil
	}
	hooks, ok := root["hooks"].(map[string]any)
	if !ok {
		return nil
	}
	for k, v := range hooks {
		arr, _ := v.([]any)
		cleaned := stripQtermCommands(arr)
		if len(cleaned) == 0 {
			delete(hooks, k)
		} else {
			hooks[k] = cleaned
		}
	}
	root["hooks"] = hooks
	return core.SaveUserJSON(path, root)
}

func stripQtermCommands(entries []any) []any {
	out := make([]any, 0, len(entries))
	for _, e := range entries {
		em, ok := e.(map[string]any)
		if !ok {
			out = append(out, e)
			continue
		}
		cmd, _ := em["command"].(string)
		if strings.Contains(cmd, core.HookMarker) ||
			strings.Contains(cmd, "plugins/local/qterm") ||
			strings.Contains(cmd, "relay.sh") && strings.Contains(cmd, "cursor") {
			continue
		}
		out = append(out, e)
	}
	return out
}

// removeQtermPermissions takes qterm:* out of ~/.cursor/permissions.json.
// https://cursor.com/docs/reference/permissions
func removeQtermPermissions() error {
	path := permissionsJSON()
	root := map[string]any{}
	if err := jsonc.ReadFile(path, &root); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	list := core.AsStringSlice(root["mcpAllowlist"])
	if !slices.Contains(list, "qterm:*") {
		return nil
	}
	root["mcpAllowlist"] = core.RemoveStringExact(list, "qterm:*")
	return core.SaveUserJSON(path, root)
}

// CLIInstallCommand installs Cursor Agent with its own installer.
func (adapter) CLIInstallCommand() string {
	return "sh -c 'curl -fsS https://cursor.com/install | bash'"
}
