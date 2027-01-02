package claude

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/jsonc"
)

// The plugin is in the app's own folder, and a session gets it with
// --plugin-dir: no other session on the computer has it.
// https://code.claude.com/docs/en/plugins-reference
//
// Versions before 1.5.0 installed it for every session, as qterm@local from
// ~/.claude/plugins/qterm. Connecting switches that one off; its files stay
// until it is disconnected, for the sessions that are running with them.

const localMarketplaceName = "local"

type adapter struct{}

// New returns the Claude Code CLI adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string         { return "claude" }
func (adapter) Name() string       { return "Claude Code" }
func (adapter) Binaries() []string { return []string{"claude"} }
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
	return core.MapHookDefault("claude", "Claude Code", raw)
}

func (a adapter) Install(ctx core.InstallCtx) (core.InstallResult, error) {
	// An already-connected plugin can be refreshed from disk when `claude` is
	// missing from the GUI PATH. A first connect still needs the CLI.
	if err := core.RequireCLI(a); err != nil && !pluginInstalled() {
		return core.InstallResult{CLI: a.ID()}, err
	}
	return install(ctx)
}

func (adapter) Uninstall(core.InstallCtx) error {
	return uninstall()
}

func pluginsDir() string {
	return filepath.Join(core.UserHomeDir(), ".claude", "plugins")
}

func pluginRoot() string { return core.SessionPluginRoot("claude") }

// SessionPluginArgs implements core.SessionPlugin. With "=" each flag takes the
// one value; without, it takes every word that follows it.
func (adapter) SessionPluginArgs() string {
	if !pluginInstalled() {
		return ""
	}
	return "--plugin-dir=" + core.ShellQuote(pluginRoot()) +
		" --allowedTools=" + core.ShellQuote(strings.Join(pluginTools, ","))
}

// pluginTools are Qterm's tools and skill, which are never asked about.
// https://code.claude.com/docs/en/mcp#plugin-provided-mcp-servers
var pluginTools = []string{"mcp__plugin_qterm_qterm", "Skill(qterm:qterm-terminal)"}

// everywhereRoot is where the plugin was while every session had it.
func everywhereRoot() string {
	return filepath.Join(pluginsDir(), core.PluginName)
}

func legacySkillsPluginRoot() string {
	return filepath.Join(core.UserHomeDir(), ".claude", "skills", core.PluginName)
}

func settingsJSON() string {
	return filepath.Join(core.UserHomeDir(), ".claude", "settings.json")
}

func userMCPJSON() string {
	return filepath.Join(core.UserHomeDir(), ".claude.json")
}

func marketplaceJSON() string {
	return filepath.Join(pluginsDir(), ".claude-plugin", "marketplace.json")
}

func install(ctx core.InstallCtx) (core.InstallResult, error) {
	root := pluginRoot()
	if err := os.MkdirAll(filepath.Join(root, ".claude-plugin"), 0o755); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}
	if err := core.WritePluginRelay(filepath.Join(root, "hooks", "relay.sh"), ctx.DataDir, ctx.Token, "claude"); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, ".claude-plugin", "plugin.json"), map[string]any{
		"name":        core.PluginName,
		"version":     core.Version,
		"description": "Connect Claude Code to the Qterm macOS terminal — live status, rename, and app control.",
		"author":      map[string]any{"name": "Qterm", "url": "https://github.com/Darshan-Naik/Qterm"},
		"keywords":    []string{"terminal", "hooks", "mcp"},
		"mcpServers":  "./.mcp.json",
	}); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}

	if err := core.WriteConfigJSON(hooksFile(), map[string]any{
		"description": "Qterm agent bridge (" + core.HookMarker + ")",
		"hooks":       pluginHooks(),
	}); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}
	if err := core.WriteConfigJSON(filepath.Join(root, ".mcp.json"), map[string]any{
		"mcpServers": map[string]any{"qterm": core.QtermMCPServer(ctx.MCPCommand, ctx.DataDir, ctx.Token)},
	}); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}
	if err := core.WriteQtermSkill(filepath.Join(root, "skills", "qterm-terminal")); err != nil {
		return core.InstallResult{CLI: "claude"}, err
	}
	if installedEverywhere() {
		switchOffEverywhere()
	}
	return core.InstallResult{
		CLI:       "claude",
		Installed: true,
		Message:   "Claude Code sessions started in Qterm have its tools and live status.",
	}, nil
}

func uninstall() error {
	err := os.RemoveAll(pluginRoot())
	if _, gone := os.Stat(everywhereRoot()); gone != nil {
		return err
	}
	// The one an earlier version installed for every session.
	_ = exec.Command("claude", "plugin", "uninstall", "qterm@"+localMarketplaceName).Run()
	_ = exec.Command("claude", "plugin", "disable", "qterm@"+localMarketplaceName).Run()
	switchOffEverywhere()
	_ = core.RemoveQtermHooks(settingsJSON())
	_ = core.RemoveMCP(userMCPJSON())
	_ = clearClaudePluginCache()
	_ = os.RemoveAll(everywhereRoot())
	_ = os.RemoveAll(legacySkillsPluginRoot())
	_ = removeQtermFromMarketplace()
	return err
}

func pluginInstalled() bool {
	_, err := os.Stat(filepath.Join(pluginRoot(), ".claude-plugin", "plugin.json"))
	return err == nil
}

// installedEverywhere reports the plugin an earlier version installed for every
// session, while it is on.
func installedEverywhere() bool {
	b, err := os.ReadFile(settingsJSON())
	if err != nil {
		return false
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return false
	}
	on, _ := root["enabledPlugins"].(map[string]any)
	return on["qterm@"+localMarketplaceName] == true || on["qterm@skills-dir"] == true
}

// switchOffEverywhere has no new session load that one.
func switchOffEverywhere() {
	_ = disablePluginKey("qterm@" + localMarketplaceName)
	_ = disablePluginKey("qterm@skills-dir")
	_ = removeQtermPermissions()
	_ = dropInstalledQtermEntries()
}

func removeQtermFromMarketplace() error {
	path := marketplaceJSON()
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return nil
	}
	plugins, _ := root["plugins"].([]any)
	out := make([]any, 0, len(plugins))
	for _, p := range plugins {
		pm, ok := p.(map[string]any)
		if ok {
			if name, _ := pm["name"].(string); name == core.PluginName {
				continue
			}
		}
		out = append(out, p)
	}
	root["plugins"] = out
	if len(out) == 0 {
		_ = os.Remove(path)
		return nil
	}
	return core.SaveUserJSON(path, root)
}

func disablePluginKey(key string) error {
	path := settingsJSON()
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return nil
	}
	if ep, ok := root["enabledPlugins"].(map[string]any); ok {
		delete(ep, key)
		root["enabledPlugins"] = ep
		return core.SaveUserJSON(path, root)
	}
	return nil
}

// qtermAllowRules are what the plugin for every session had in the user's settings.
func qtermAllowRules() []string {
	return []string{
		"mcp__plugin_qterm_qterm",
		"mcp__plugin_qterm_qterm__*",
		"mcp__qterm",
		"mcp__qterm__*",
		"Skill(qterm-terminal)",
	}
}

func removeQtermPermissions() error {
	path := settingsJSON()
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	root := map[string]any{}
	if err := core.ReadUserJSON(path, b, &root); err != nil {
		return err
	}
	perms, _ := root["permissions"].(map[string]any)
	if perms == nil {
		return nil
	}
	allow := core.AsStringSlice(perms["allow"])
	for _, rule := range qtermAllowRules() {
		allow = core.RemoveStringExact(allow, rule)
	}
	perms["allow"] = allow
	return core.SaveUserJSON(path, root)
}

// InstructionOption implements core.InstructionTaker.
func (adapter) InstructionOption(text string) (string, string) {
	return "--append-system-prompt ", text
}

// CLIInstallCommand installs Claude Code with its native installer.
func (adapter) CLIInstallCommand() string {
	return "sh -c 'curl -fsSL https://claude.ai/install.sh | bash'"
}
