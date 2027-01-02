package grok

import (
	"fmt"
	"os"
	"path/filepath"

	"qterm/internal/agentcli/core"
)

// The plugin is in the app's own folder, and a session gets it with
// --plugin-dir (which its help leaves out): no other session has it, and none
// asks whether to trust it. Versions before 1.5.0 installed it for every
// session, in ~/.grok/plugins and ~/.grok/hooks/qterm.json.
// https://docs.x.ai/docs/grok-cli/plugins
// https://docs.x.ai/docs/grok-cli/hooks

type adapter struct{}

// New returns the Grok Build CLI adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string         { return "grok" }
func (adapter) Name() string       { return "Grok Build" }
func (adapter) Binaries() []string { return []string{"grok"} }
func (a adapter) Available() (string, bool) {
	return core.LookPath(a.Binaries())
}
func (adapter) Installed() bool    { return pluginInstalled() }
func (adapter) PluginRoot() string { return pluginRoot() }

// SnapshotRoots: there are no copies to keep up with.
func (adapter) SnapshotRoots() []string { return nil }
func (adapter) RelayPath() string {
	return filepath.Join(pluginRoot(), "hooks", "relay.sh")
}
func (adapter) MapHook(raw map[string]any) []core.Intent {
	cwd := core.FirstString(raw, "cwd", "Cwd", "workspaceRoot", "GROK_WORKSPACE_ROOT")
	return core.ParseHook(core.ParseInput{
		Source:    "grok",
		Title:     "Grok Build",
		Event:     core.FirstString(raw, "hook_event_name", "hookEventName", "event", "name", "GROK_HOOK_EVENT"),
		SessionID: core.FirstString(raw, "session_id", "sessionId", "GROK_SESSION_ID"),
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

func grokHome() string {
	if h := os.Getenv("GROK_HOME"); h != "" {
		return h
	}
	return filepath.Join(core.UserHomeDir(), ".grok")
}

func pluginRoot() string { return core.SessionPluginRoot("grok") }

// SessionPluginArgs implements core.SessionPlugin.
func (adapter) SessionPluginArgs() string {
	if !pluginInstalled() {
		return ""
	}
	return "--plugin-dir=" + core.ShellQuote(pluginRoot())
}

func configToml() string {
	return filepath.Join(grokHome(), "config.toml")
}

func userHooksJSON() string {
	return filepath.Join(grokHome(), "hooks", "qterm.json")
}

func hookCommand(relay string) string {
	return fmt.Sprintf(`/bin/bash %q grok "${GROK_HOOK_EVENT}"`, relay)
}

func hookOpts() map[string]any {
	return map[string]any{
		"timeout": 5,
		"env": map[string]any{
			"QTERM_SESSION_ID": "${QTERM_SESSION_ID}",
			"QTERM_PROJECT_ID": "${QTERM_PROJECT_ID}",
		},
	}
}

func hookEvents() []string {
	return []string{
		"SessionStart", "SessionEnd", "UserPromptSubmit",
		"Stop", "StopFailure", "StopCancelled",
		"Notification", "PermissionDenied",
		"PreToolUse", "PostToolUse", "PostToolUseFailure",
	}
}

func writeGrokHooks(path, relay string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	hooks := core.NestedCommandHooks(hookEvents(), hookCommand(relay), nil, hookOpts())
	return core.WriteConfigJSON(path, map[string]any{
		"description": "Qterm agent bridge (" + core.HookMarker + ")",
		"hooks":       hooks,
	})
}

func install(ctx core.InstallCtx) (core.InstallResult, error) {
	root := pluginRoot()
	relay := filepath.Join(root, "hooks", "relay.sh")
	if err := os.MkdirAll(filepath.Join(root, ".grok-plugin"), 0o755); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := os.MkdirAll(filepath.Join(root, "hooks"), 0o755); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := core.WritePluginRelay(relay, ctx.DataDir, ctx.Token, "grok"); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}

	manifest := map[string]any{
		"name":        core.PluginName,
		"version":     core.Version,
		"description": "Connect Grok Build to the Qterm macOS terminal: live status, rename, and app control.",
		"author":      map[string]any{"name": "Qterm", "url": "https://github.com/Darshan-Naik/Qterm"},
		"keywords":    []string{"terminal", "hooks", "mcp"},
		"hooks":       "./hooks/hooks.json",
		"mcpServers":  "./.mcp.json",
		"skills":      "./skills/",
	}
	if err := core.WriteConfigJSON(filepath.Join(root, ".grok-plugin", "plugin.json"), manifest); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, "plugin.json"), manifest); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := writeGrokHooks(filepath.Join(root, "hooks", "hooks.json"), relay); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, ".mcp.json"), map[string]any{
		"mcpServers": map[string]any{"qterm": core.QtermMCPServer(ctx.MCPCommand, ctx.DataDir, ctx.Token)},
	}); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}
	if err := core.WriteQtermSkill(filepath.Join(root, "skills", "qterm-terminal")); err != nil {
		return core.InstallResult{CLI: "grok"}, err
	}

	// Left on, it would say everything twice.
	removeEverywhere()
	return core.InstallResult{
		CLI:       "grok",
		Installed: true,
		Message:   "Grok Build sessions started in Qterm have its tools and live status.",
	}, nil
}

func uninstall() error {
	removeEverywhere()
	return os.RemoveAll(pluginRoot())
}

// removeEverywhere removes what an earlier version installed for every session.
func removeEverywhere() {
	installed := filepath.Join(grokHome(), "plugins", core.PluginName)
	_, noHooks := os.Stat(userHooksJSON())
	_, noPlugin := os.Stat(installed)
	if noHooks != nil && noPlugin != nil {
		return
	}
	if bin, err := core.FirstBinary("grok"); err == nil {
		_, _ = core.RunCLI(core.DefaultToolsTimeout, bin, "plugin", "uninstall", core.PluginName, "--confirm")
	}
	_ = setPluginEnabledInToml(configToml(), core.PluginName, false)
	_ = os.Remove(userHooksJSON())
	_ = os.RemoveAll(installed)
}

func pluginInstalled() bool {
	_, err := os.Stat(filepath.Join(pluginRoot(), "plugin.json"))
	return err == nil
}

// CLIInstallCommand installs Grok Build with its own installer.
func (adapter) CLIInstallCommand() string {
	return "sh -c 'curl -fsSL https://x.ai/cli/install.sh | bash'"
}
