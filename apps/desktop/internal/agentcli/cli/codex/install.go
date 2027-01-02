package codex

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/control"
	"qterm/internal/jsonc"
)

const (
	// Official personal layout: plugin under ~/.codex/plugins/, catalog at ~/.agents/plugins/marketplace.json
	// (marketplace root = $HOME, source.path = ./.codex/plugins/qterm).
	personalMarketplaceName = "home"
)

type adapter struct{}

// New returns the Codex CLI adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string         { return "codex" }
func (adapter) Name() string       { return "Codex" }
func (adapter) Binaries() []string { return []string{"codex"} }
func (a adapter) Available() (string, bool) {
	return core.LookPath(a.Binaries())
}
func (adapter) Installed() bool    { return pluginInstalled() }
func (adapter) PluginRoot() string { return pluginRoot() }
func (adapter) SnapshotRoots() []string {
	return []string{
		filepath.Join(home(), "plugins"),
		filepath.Join(home(), "installed-plugins"),
		filepath.Join(core.UserHomeDir(), ".agents", "plugins"),
	}
}
func (adapter) RelayPath() string {
	return filepath.Join(pluginRoot(), "hooks", "relay.sh")
}
func (adapter) MapHook(raw map[string]any) []core.Intent {
	return core.MapHookDefault("codex", "Codex", raw)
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

func home() string {
	return filepath.Join(core.UserHomeDir(), ".codex")
}

func pluginRoot() string {
	return filepath.Join(home(), "plugins", core.PluginName)
}

func configToml() string {
	return filepath.Join(home(), "config.toml")
}

func userHooksJSON() string {
	return filepath.Join(home(), "hooks.json")
}

func personalMarketplaceJSON() string {
	return filepath.Join(core.UserHomeDir(), ".agents", "plugins", "marketplace.json")
}

func legacyMarketplaceRoot() string {
	return filepath.Join(home(), "qterm-marketplace")
}

// install writes ~/.codex/plugins/qterm (hooks + MCP + skill), upserts the
// personal marketplace catalog, and cleans legacy installs. The plugin stays
// switched off in the config: a session started in Qterm switches it on for
// itself (SessionPluginArgs), and no other has it. As a plugin its hooks are
// trusted under a name of their own; given on the command line they would share
// theirs with every other app that does so, and be asked about again and again.
func install(ctx core.InstallCtx) (core.InstallResult, error) {
	root := pluginRoot()
	if err := os.MkdirAll(filepath.Join(root, ".codex-plugin"), 0o755); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := os.MkdirAll(filepath.Join(root, "hooks"), 0o755); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}

	if err := core.WritePluginRelay(filepath.Join(root, "hooks", "relay.sh"), ctx.DataDir, ctx.Token, "codex"); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := writePluginManifest(root); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := writePluginHooks(root); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := writePluginMCP(root, ctx.MCPCommand, ctx.DataDir, ctx.Token); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := core.WriteQtermSkill(filepath.Join(root, "skills", "qterm-terminal")); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	marketName, err := upsertPersonalMarketplaceEntry()
	if err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	if err := ensurePersonalMarketplaceRegistered(marketName); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	_ = exec.Command("codex", "plugin", "marketplace", "add", core.UserHomeDir()).Run()
	_ = exec.Command("codex", "plugin", "add", core.PluginName+"@"+marketName).Run()
	// Adding it switched it on.
	if err := keepPluginOff(marketName); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}

	// Clean legacy installs (root hooks.json + nested qterm-marketplace + top-level mcp).
	_ = stripQtermFromUserHooksJSON(userHooksJSON())
	_ = removeMCPToml()
	_ = os.RemoveAll(legacyMarketplaceRoot())
	if err := core.PublishQtermPlugin(root, (adapter{}).SnapshotRoots()); err != nil {
		return core.InstallResult{CLI: "codex"}, err
	}
	refreshCodexPlugin(marketName)

	return core.InstallResult{
		CLI:       "codex",
		Installed: true,
		Message:   "Codex sessions started in Qterm have its tools and live status.",
	}, nil
}

// refreshed is for tests to wait on.
var refreshed sync.WaitGroup

func refreshCodexPlugin(marketName string) {
	refreshed.Add(1)
	go func() {
		defer refreshed.Done()
		bin, err := core.FirstBinary("codex")
		if err != nil {
			return
		}
		core.RefreshCLI(bin, "plugin", "marketplace", "upgrade", marketName)
		core.RefreshCLI(bin, "plugin", "add", core.PluginName+"@"+marketName)
		_ = keepPluginOff(marketName)
	}()
}

func uninstall() error {
	marketName := readPersonalMarketplaceName()
	_ = disablePlugin(marketName)
	_ = exec.Command("codex", "plugin", "remove", core.PluginName+"@"+marketName).Run()
	_ = removeQtermFromPersonalMarketplace()
	_ = stripQtermFromUserHooksJSON(userHooksJSON())
	_ = removeMCPToml()
	_ = os.RemoveAll(pluginRoot())
	_ = os.RemoveAll(legacyMarketplaceRoot())
	return nil
}

func pluginInstalled() bool {
	if _, err := os.Stat(filepath.Join(pluginRoot(), ".codex-plugin", "plugin.json")); err != nil {
		return false
	}
	b, err := os.ReadFile(configToml())
	if err != nil {
		return false
	}
	// Under this marketplace, or the one earlier versions used. Off is how it is kept.
	s := string(b)
	return strings.Contains(s, `plugins."`+pluginKey(readPersonalMarketplaceName())+`"`) ||
		strings.Contains(s, `plugins."`+pluginKey(core.PluginName)+`"`)
}

// SessionPluginArgs implements core.SessionPlugin. A table, as the CLI reads a
// dotted key with the plugin's name in it as another one; what the config says
// of this plugin and of others stays.
func (adapter) SessionPluginArgs() string {
	if !pluginInstalled() {
		return ""
	}
	return "-c " + core.ShellQuote(fmt.Sprintf("plugins={%q={enabled=true}}", pluginKey(readPersonalMarketplaceName())))
}

func writePluginManifest(root string) error {
	manifest := map[string]any{
		"name":        core.PluginName,
		"version":     core.Version,
		"description": "Connect Codex to the Qterm macOS terminal — live status, rename, and app control.",
		"author": map[string]any{
			"name": "Qterm",
			"url":  "https://github.com/Darshan-Naik/Qterm",
		},
		"license":    "MIT",
		"keywords":   []string{"terminal", "hooks", "mcp"},
		"hooks":      "./hooks/hooks.json",
		"mcpServers": "./.mcp.json",
		"skills":     "./skills/",
		"interface": map[string]any{
			"displayName":      "Qterm",
			"shortDescription": "Terminal bridge for status, rename, and app control",
			"longDescription":  "Installs command hooks and an MCP server so Codex can update Qterm terminals, projects, and theme while showing live agent status in the sidebar.",
			"developerName":    "Qterm",
			"category":         "Developer Tools",
			"capabilities":     []string{"Read", "Write"},
			"defaultPrompt": []string{
				"Use the Qterm rename_terminal MCP tool to rename this terminal",
				"List Qterm terminals with list_terminals",
			},
		},
	}
	return core.WriteConfigJSON(filepath.Join(root, ".codex-plugin", "plugin.json"), manifest)
}

func writePluginHooks(root string) error {
	events := []string{
		"SessionStart", "SessionEnd", "UserPromptSubmit", "Stop",
		"Notification", "PermissionRequest", "PreToolUse", "PostToolUse",
		"RequestUserInput",
	}
	hooks := map[string]any{}
	for _, event := range events {
		timeout := 5
		if event == "SessionEnd" {
			timeout = 3
		}
		hooks[event] = []any{
			map[string]any{
				"hooks": []any{
					map[string]any{
						"type":          "command",
						"command":       `bash "${PLUGIN_ROOT}/hooks/relay.sh" codex`,
						"timeout":       timeout,
						"statusMessage": "Qterm",
					},
				},
			},
		}
	}
	return core.WriteConfigJSON(filepath.Join(root, "hooks", "hooks.json"), map[string]any{
		"description": "Qterm agent bridge (" + core.HookMarker + ")",
		"hooks":       hooks,
	})
}

func writePluginMCP(root, mcpCommand, dataDir, token string) error {
	return core.WriteConfigJSON(filepath.Join(root, ".mcp.json"), map[string]any{
		"mcpServers": map[string]any{"qterm": codexMCPServer(mcpCommand, dataDir, token)},
	})
}

// codexMCPServer is the shared server entry plus env_vars: Codex starts MCP
// servers with a minimal environment, so the session the agent runs in has to
// be forwarded by name for the control tools to know their caller.
func codexMCPServer(mcpCommand, dataDir, token string) map[string]any {
	server := core.QtermMCPServer(mcpCommand, dataDir, token)
	server["env_vars"] = []any{"QTERM_SESSION_ID", control.EnvSocket}
	return server
}

func qtermMarketplacePluginEntry() map[string]any {
	return map[string]any{
		"name": core.PluginName,
		"source": map[string]any{
			"source": "local",
			"path":   "./.codex/plugins/qterm",
		},
		"policy": map[string]any{
			"installation":   "AVAILABLE",
			"authentication": "ON_INSTALL",
		},
		"category": "Developer Tools",
	}
}

func upsertPersonalMarketplaceEntry() (marketName string, err error) {
	path := personalMarketplaceJSON()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return "", err
	}
	root := map[string]any{}
	if b, readErr := os.ReadFile(path); readErr == nil && len(b) > 0 {
		if err := core.ReadUserJSON(path, b, &root); err != nil {
			return "", err
		}
	}
	marketName = personalMarketplaceName
	if n, ok := root["name"].(string); ok && n != "" {
		marketName = n
	} else {
		root["name"] = marketName
	}
	if _, ok := root["interface"]; !ok {
		root["interface"] = map[string]any{"displayName": "Home"}
	}

	plugins, _ := root["plugins"].([]any)
	out := make([]any, 0, len(plugins)+1)
	for _, p := range plugins {
		pm, ok := p.(map[string]any)
		if !ok {
			out = append(out, p)
			continue
		}
		if name, _ := pm["name"].(string); name == core.PluginName {
			continue // replace
		}
		out = append(out, p)
	}
	out = append(out, qtermMarketplacePluginEntry())
	root["plugins"] = out
	return marketName, core.SaveUserJSON(path, root)
}

func readPersonalMarketplaceName() string {
	b, err := os.ReadFile(personalMarketplaceJSON())
	if err != nil {
		return personalMarketplaceName
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return personalMarketplaceName
	}
	if n, ok := root["name"].(string); ok && n != "" {
		return n
	}
	return personalMarketplaceName
}

func removeQtermFromPersonalMarketplace() error {
	path := personalMarketplaceJSON()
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
	return core.SaveUserJSON(path, root)
}

func ensurePersonalMarketplaceRegistered(marketName string) error {
	path := configToml()
	err := jsonc.EditFile(path, func(src []byte) ([]byte, error) {
		return []byte(ensureHooksFeature(string(src))), nil
	})
	if err != nil {
		return err
	}
	return core.SetTOMLTables(path, isLegacyMarketplace, core.TOMLTable{
		Path: []string{"marketplaces", marketName},
		Body: fmt.Sprintf("last_updated = %q\nsource_type = \"local\"\nsource = %q",
			time.Now().UTC().Format(time.RFC3339), core.UserHomeDir()),
		IfMissing: true,
	})
}

func disablePlugin(marketName string) error {
	return core.SetTOMLTables(configToml(), func(path []string) bool {
		return isPluginTable(path, marketName) || isLegacyMarketplace(path)
	})
}

func stripQtermFromUserHooksJSON(path string) error {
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
		groups, _ := v.([]any)
		cleaned := core.StripQtermGroups(groups)
		if len(cleaned) == 0 {
			delete(hooks, k)
		} else {
			hooks[k] = cleaned
		}
	}
	root["hooks"] = hooks
	if desc, ok := root["description"].(string); ok && strings.Contains(desc, core.HookMarker) {
		delete(root, "description")
	}
	return core.SaveUserJSON(path, root)
}

// InstructionOption implements core.InstructionTaker. The CLI reads the value
// as TOML; a JSON string is one, and carries the line breaks.
func (adapter) InstructionOption(text string) (string, string) {
	quoted, _ := json.Marshal(text)
	return "-c developer_instructions=", string(quoted)
}

// MCPOption implements core.MCPTaker. The CLI lays the value over the servers
// of the user's own configuration, which stay.
func (adapter) MCPOption(servers []core.NamedMCPServer) core.MCPOption {
	return core.MCPOption{Flag: "-c mcp_servers=", File: core.MCPInlineTOML(servers), Inline: true}
}

// CLIInstallCommand installs the Codex CLI from npm.
func (adapter) CLIInstallCommand() string { return "npm install -g @openai/codex" }
