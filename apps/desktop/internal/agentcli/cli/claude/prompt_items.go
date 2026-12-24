package claude

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"qterm/internal/agentcli/core"
)

// ListForPrompt reads the installed skills and plugins from disk.
func (adapter) ListForPrompt(projectPath string) []core.ToolItem {
	return append(listStandaloneSkills(), listEnabledPluginsFS(projectPath)...)
}

// enabledPlugins merges the user's and the project's switches; the closest wins.
func enabledPlugins(projectPath string) map[string]bool {
	files := []string{settingsJSON()}
	if projectPath != "" {
		files = append(files,
			filepath.Join(projectPath, ".claude", "settings.json"),
			filepath.Join(projectPath, ".claude", "settings.local.json"))
	}
	out := map[string]bool{}
	for _, path := range files {
		var doc struct {
			EnabledPlugins map[string]bool `json:"enabledPlugins"`
		}
		b, err := os.ReadFile(path)
		if err != nil || json.Unmarshal(b, &doc) != nil {
			continue
		}
		for id, on := range doc.EnabledPlugins {
			out[id] = on
		}
	}
	return out
}

func listEnabledPluginsFS(projectPath string) []core.ToolItem {
	enabled := enabledPlugins(projectPath)
	installed := readInstalledPlugins(installedPluginsJSON())
	ids := make([]string, 0, len(installed))
	for id := range installed {
		if enabled[id] {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	out := make([]core.ToolItem, 0, len(ids))
	for _, id := range ids {
		name, _, _ := strings.Cut(id, "@")
		item := core.ToolItem{
			ID: id, Name: name, Kind: core.ToolKindPlugin,
			Enabled: true, System: core.IsQtermToolID(id),
		}
		enrichPluginFromDisk(&item, installed[id].InstallPath)
		out = append(out, item)
	}
	return out
}
