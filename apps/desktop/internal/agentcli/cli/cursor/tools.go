package cursor

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

func (adapter) ToolsCaps() core.ToolsCaps {
	return core.ToolsCaps{
		List:               true,
		Install:            false,
		Uninstall:          true, // skills; plugins are Cursor's own
		Enable:             false,
		Update:             false,
		Kinds:              []core.ToolKind{core.ToolKindPlugin, core.ToolKindSkill, core.ToolKindMCP},
		InstallPlaceholder: "",
		Hint:               "Plugins are managed in Cursor itself.",
		MCPStatus:          true,
	}
}

func (adapter) ListTools() ([]core.ToolItem, error) {
	var out []core.ToolItem
	out = append(out, listPlugins()...)
	out = append(out, listSkills()...)
	out = append(out, mcpServers().List()...)
	return out, nil
}

func (adapter) InstallTool(core.ToolKind, string) error {
	return fmt.Errorf("cursor: install from Qterm is not supported — use Cursor Customize / Marketplace")
}

func (adapter) UninstallTool(kind core.ToolKind, id string) error {
	if kind == core.ToolKindSkill {
		return skills().Delete(id)
	}
	return fmt.Errorf("cursor: uninstall from Qterm is not supported — use Cursor Customize / Marketplace")
}

func (adapter) SetToolEnabled(core.ToolKind, string, bool) error {
	return fmt.Errorf("cursor: enable/disable from Qterm is not supported")
}

func (adapter) UpdateTool(core.ToolKind, string) error {
	return fmt.Errorf("cursor: update from Qterm is not supported — use Cursor Customize / Marketplace")
}

func listPlugins() []core.ToolItem {
	var out []core.ToolItem
	roots := []string{
		filepath.Join(core.UserHomeDir(), ".cursor", "plugins", "local"),
		filepath.Join(core.UserHomeDir(), ".cursor", "plugins"),
	}
	seen := map[string]bool{}
	for _, root := range roots {
		entries, _ := os.ReadDir(root)
		for _, e := range entries {
			if !e.IsDir() || e.Name() == "local" || e.Name() == "cache" || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			if seen[e.Name()] {
				continue
			}
			seen[e.Name()] = true
			dir := filepath.Join(root, e.Name())
			ver := readPluginVersion(dir)
			out = append(out, core.ToolItem{
				ID: e.Name(), Name: e.Name(), Kind: core.ToolKindPlugin,
				Version: ver, Source: dir, Enabled: true,
				System: core.IsQtermToolID(e.Name()),
			})
		}
	}
	return out
}

func listSkills() []core.ToolItem {
	bundled := core.SkillStore{GlobalDirs: []string{filepath.Join(pluginRoot(), "skills")}}
	return append(bundled.List(), skills().List()...)
}

func readPluginVersion(root string) string {
	for _, p := range []string{
		filepath.Join(root, ".cursor-plugin", "plugin.json"),
		filepath.Join(root, "plugin.json"),
	} {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var m map[string]any
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		if s, ok := m["version"].(string); ok {
			return s
		}
	}
	return ""
}
