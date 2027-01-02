package agy

import (
	"os"
	"os/exec"
	"path/filepath"

	"qterm/internal/agentcli/core"
)

// The Antigravity CLI takes neither a plugin nor MCP servers for one session, so
// all it has of Qterm is the hooks that say what it is doing (hooks.go). What
// they run is in the app's own folder. Versions before 1.5.0 installed a plugin
// for every session, in ~/.gemini/antigravity-cli/plugins/qterm.
//
// Antigravity hooks use a different schema than Gemini/Claude:
//
//	{ "qterm-bridge": { "PreInvocation": [...], "Stop": [...], "PostToolUse": [{matcher, hooks}] } }
//
// Events: PreInvocation, PostInvocation, PreToolUse, PostToolUse, Stop.
// Timeouts are seconds. Payload uses conversationId (no hook_event_name) — relay injects it.

type adapter struct{}

// New returns the Antigravity CLI adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string         { return "agy" }
func (adapter) Name() string       { return "Antigravity" }
func (adapter) Binaries() []string { return []string{"agy", "antigravity"} }
func (a adapter) Available() (string, bool) {
	return core.LookPath(a.Binaries())
}
func (adapter) Installed() bool    { return pluginInstalled() }
func (adapter) PluginRoot() string { return pluginRoot() }

// SnapshotRoots: there are no copies to keep up with.
func (adapter) SnapshotRoots() []string { return nil }
func (adapter) RelayPath() string {
	return filepath.Join(pluginRoot(), "scripts", "relay.sh")
}

// canonicalTool maps Antigravity's snake_case tool names onto canonical names.
var canonicalTool = map[string]string{
	"read_file":       "Read",
	"edit_file":       "Edit",
	"write_file":      "Write",
	"run_command":     "Bash",
	"search_web":      "WebSearch",
	"invoke_subagent": "Agent",
}

func normalizeAgyToolName(name string) string {
	if mapped, ok := canonicalTool[name]; ok {
		return mapped
	}
	return name
}

func normalizeAgyRaw(raw map[string]any) map[string]any {
	if raw == nil {
		return nil
	}
	toolName := core.FirstString(raw, "tool_name", "toolName", "tool")
	if toolName == "" {
		toolName = core.NestedString(raw, "tool", "name")
	}
	if toolName == "" {
		toolName = core.NestedString(raw, "toolCall", "name")
	}
	normalized := normalizeAgyToolName(toolName)
	needsCopy := normalized != "" && normalized != toolName
	if !needsCopy && toolName != "" && core.FirstString(raw, "tool_name", "toolName", "tool") == "" && core.NestedString(raw, "toolCall", "name") != "" {
		needsCopy = true
	}
	if !needsCopy {
		return raw
	}
	cp := make(map[string]any, len(raw)+1)
	for k, v := range raw {
		cp[k] = v
	}
	cp["tool_name"] = normalized
	return cp
}

func (adapter) MapHook(raw map[string]any) []core.Intent {
	raw = normalizeAgyRaw(raw)
	return core.ParseHook(core.ParseInput{
		Source:    "agy",
		Title:     "Antigravity",
		Event:     core.FirstString(raw, "hook_event_name", "hookEventName", "event", "name"),
		SessionID: core.FirstString(raw, "conversationId", "conversation_id", "session_id", "sessionId"),
		Cwd:       core.FirstString(raw, "cwd", "Cwd"),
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

func pluginRoot() string { return core.SessionPluginRoot("agy") }

// everywhereRoot is where an earlier version's plugin was.
func everywhereRoot() string {
	return filepath.Join(core.UserHomeDir(), ".gemini", "antigravity-cli", "plugins", core.PluginName)
}

func legacyHooksJSON() string {
	return filepath.Join(core.UserHomeDir(), ".gemini", "antigravity-cli", "hooks.json")
}

func install(ctx core.InstallCtx) (core.InstallResult, error) {
	root := pluginRoot()
	if err := os.MkdirAll(filepath.Join(root, "scripts"), 0o755); err != nil {
		return core.InstallResult{CLI: "agy"}, err
	}
	relay := filepath.Join(root, "scripts", "relay.sh")
	if err := core.WritePluginRelay(relay, ctx.DataDir, ctx.Token, "agy"); err != nil {
		return core.InstallResult{CLI: "agy"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, "plugin.json"), map[string]any{
		"name":    core.PluginName,
		"version": core.Version,
	}); err != nil {
		return core.InstallResult{CLI: "agy"}, err
	}
	if err := registerHooks(); err != nil {
		return core.InstallResult{CLI: "agy"}, err
	}
	removeEverywhere()
	return core.InstallResult{
		CLI:       "agy",
		Installed: true,
		Message:   "Antigravity sessions in Qterm show live status.",
	}, nil
}

func uninstall() error {
	_ = unregisterHooks()
	removeEverywhere()
	return os.RemoveAll(pluginRoot())
}

func removeEverywhere() {
	_ = core.RemoveQtermHooks(legacyHooksJSON())
	if _, err := os.Stat(everywhereRoot()); err != nil {
		return
	}
	_ = exec.Command("agy", "plugin", "uninstall", core.PluginName).Run()
	_ = os.RemoveAll(everywhereRoot())
	// Its own copy, should it have kept one.
	_ = os.RemoveAll(filepath.Join(geminiConfigDir(), "plugins", core.PluginName))
}

func pluginInstalled() bool {
	_, err := os.Stat(filepath.Join(pluginRoot(), "plugin.json"))
	return err == nil
}

// CLIInstallCommand installs the Antigravity CLI with its own installer.
func (adapter) CLIInstallCommand() string {
	return "sh -c 'curl -fsSL https://antigravity.google/cli/install.sh | bash'"
}
