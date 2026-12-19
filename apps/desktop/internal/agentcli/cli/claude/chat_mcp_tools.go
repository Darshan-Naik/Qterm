package claude

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

// ToggleMCP turns one MCP server off, or back on, for this session alone.
func (c *connection) ToggleMCP(name string, enabled bool) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return errors.New("Need an MCP server name.")
	}
	_, err := c.request("mcp_toggle", map[string]any{"serverName": name, "enabled": enabled}, 2*controlTimeout)
	return err
}

// MCPTools lists the tools one connected server offers, named bare.
func (c *connection) MCPTools(name string) ([]core.ChatMCPTool, error) {
	resp, err := c.request("mcp_status", nil, controlTimeout)
	if err != nil {
		return nil, err
	}
	out := []core.ChatMCPTool{}
	for _, raw := range arr(resp["mcpServers"]) {
		s := rec(raw)
		if str(s["name"]) != name {
			continue
		}
		for _, t := range arr(s["tools"]) {
			tool := rec(t)
			bare := str(tool["name"])
			if strings.HasPrefix(bare, "mcp__") {
				if parts := strings.SplitN(bare, "__", 3); len(parts) == 3 {
					bare = parts[2]
				}
			}
			if bare == "" {
				continue
			}
			out = append(out, core.ChatMCPTool{Name: bare, Description: strings.TrimSpace(str(tool["description"]))})
		}
	}
	return out, nil
}

// Permission rules in the agent's settings: allow (no asking), ask, deny.
var ruleBehaviors = []string{"allow", "ask", "deny"}

func readSettingsFile(path string) map[string]any {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var out map[string]any
	if json.Unmarshal(b, &out) != nil {
		return nil
	}
	return out
}

func rulesIn(settings map[string]any, behavior string) []string {
	var out []string
	for _, r := range arr(rec(settings["permissions"])[behavior]) {
		if s, ok := r.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

// localSettings is this project's own, uncommitted settings: where the
// agent itself saves a "don't ask again", so where a choice made here goes.
func localSettings(cwd string) string {
	return filepath.Join(cwd, ".claude", "settings.local.json")
}

// ReadMCPToolPermissions is every tool of server that a rule names, with
// what the rules come to; a rule for the whole server is filed under "*".
// Blocking wins over asking, which wins over allowing, whichever file each
// is in, as the agent has it.
func (chatProvider) ReadMCPToolPermissions(cwd, server string) (map[string]string, error) {
	prefix := "mcp__" + mcpWireName(server)
	files := []map[string]any{readSettingsFile(settingsJSON())}
	if cwd != "" {
		files = append(files, readSettingsFile(filepath.Join(cwd, ".claude", "settings.json")), readSettingsFile(localSettings(cwd)))
	}
	out := map[string]string{}
	// Weakest first, so the strongest is what stays.
	for _, pair := range [][2]string{{"allow", core.MCPToolAllow}, {"ask", core.MCPToolAsk}, {"deny", core.MCPToolBlocked}} {
		for _, settings := range files {
			for _, rule := range rulesIn(settings, pair[0]) {
				switch {
				case rule == prefix || rule == prefix+"__*":
					out["*"] = pair[1]
				case strings.HasPrefix(rule, prefix+"__"):
					out[rule[len(prefix)+2:]] = pair[1]
				}
			}
		}
	}
	return out, nil
}

// SetMCPToolPermission sets (or, with "", clears) what one tool of server
// may do, in this project's local settings. Every other key is kept.
func (chatProvider) SetMCPToolPermission(cwd, server, tool, permission string) error {
	if strings.TrimSpace(cwd) == "" || strings.TrimSpace(server) == "" || strings.TrimSpace(tool) == "" {
		return errors.New("Need a project, a server and a tool.")
	}
	target := ""
	switch permission {
	case core.MCPToolAllow, core.MCPToolAsk:
		target = permission
	case core.MCPToolBlocked:
		target = "deny"
	case "":
	default:
		return errors.New("Unknown permission.")
	}
	path := localSettings(cwd)
	settings := readSettingsFile(path)
	if settings == nil {
		if _, err := os.Stat(path); err == nil {
			return errors.New("Couldn't read the project's local agent settings.")
		}
		settings = map[string]any{}
	}
	rule := "mcp__" + mcpWireName(server) + "__" + tool
	perms := rec(settings["permissions"])
	if perms == nil {
		perms = map[string]any{}
	}
	for _, behavior := range ruleBehaviors {
		_, had := perms[behavior]
		kept := []any{}
		for _, r := range rulesIn(settings, behavior) {
			if r != rule {
				kept = append(kept, r)
			}
		}
		if behavior == target {
			kept = append(kept, rule)
		}
		if len(kept) > 0 || had {
			perms[behavior] = kept
		}
	}
	settings["permissions"] = perms
	b, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, append(b, '\n'), 0o644)
}
