package codex

import (
	"regexp"
	"strings"

	"qterm/internal/agentcli/core"
)

// removeMCPToml drops Qterm's own server entry: its tools come with the plugin.
func removeMCPToml() error {
	return core.SetTOMLTables(configToml(), func(path []string) bool {
		return len(path) >= 2 && path[0] == "mcp_servers" && path[1] == core.PluginName
	})
}

func ensureHooksFeature(text string) string {
	if strings.Contains(text, "hooks = true") {
		return text
	}
	if idx := strings.Index(text, "[features]"); idx >= 0 {
		rest := text[idx+len("[features]"):]
		end := strings.Index(rest, "\n[")
		section := rest
		if end >= 0 {
			section = rest[:end]
		}
		if strings.Contains(section, "hooks") {
			updated := regexp.MustCompile(`(?m)^hooks\s*=\s*false\s*$`).ReplaceAllString(section, "hooks = true")
			if updated == section && !strings.Contains(section, "hooks = true") {
				updated = "\nhooks = true" + section
			}
			return text[:idx+len("[features]")] + updated + rest[len(section):]
		}
		insertAt := idx + len("[features]")
		return text[:insertAt] + "\nhooks = true" + text[insertAt:]
	}
	if !strings.HasSuffix(text, "\n") && text != "" {
		text += "\n"
	}
	return text + "\n[features]\nhooks = true\n"
}

// keepPluginOff has the plugin in the config, switched off, with its MCP tools
// set to approve (no prompt) for the sessions that switch it on.
// https://developers.openai.com/codex/mcp#plugin-provided-mcp-servers
func keepPluginOff(marketName string) error {
	if marketName == "" {
		marketName = personalMarketplaceName
	}
	plugin := []string{"plugins", pluginKey(marketName)}
	return core.SetTOMLTables(configToml(),
		func(path []string) bool { return isPluginTable(path, marketName) },
		core.TOMLTable{Path: plugin, Body: "enabled = false"},
		core.TOMLTable{
			Path: append(plugin[:2:2], "mcp_servers", core.PluginName),
			Body: "enabled = true\ndefault_tools_approval_mode = \"approve\"",
		},
	)
}

func pluginKey(marketName string) string { return core.PluginName + "@" + marketName }

// isPluginTable reports the plugin's tables, under this marketplace or the one
// earlier versions used.
func isPluginTable(path []string, marketName string) bool {
	return len(path) >= 2 && path[0] == "plugins" &&
		(path[1] == pluginKey(core.PluginName) || marketName != "" && path[1] == pluginKey(marketName))
}

func isLegacyMarketplace(path []string) bool {
	return len(path) == 2 && path[0] == "marketplaces" && path[1] == core.PluginName
}
