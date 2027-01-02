package claude

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/jsonc"
)

// clearClaudePluginCache drops the copies Claude made of the plugin it had
// installed for every session.
func clearClaudePluginCache() error {
	cache := filepath.Join(pluginsDir(), "cache")
	return filepath.WalkDir(cache, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		if !d.IsDir() || d.Name() != core.PluginName {
			return nil
		}
		if err := os.RemoveAll(path); err != nil {
			return err
		}
		return fs.SkipDir
	})
}

func installedPluginsJSON() string {
	return filepath.Join(pluginsDir(), "installed_plugins.json")
}

func dropInstalledQtermEntries() error {
	path := installedPluginsJSON()
	b, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var root map[string]any
	if jsonc.Unmarshal(b, &root) != nil {
		return nil
	}
	plugins, _ := root["plugins"].(map[string]any)
	if len(plugins) == 0 {
		return nil
	}
	changed := false
	for key := range plugins {
		if isQtermPluginKey(key) {
			delete(plugins, key)
			changed = true
		}
	}
	if !changed {
		return nil
	}
	root["plugins"] = plugins
	return core.SaveUserJSON(path, root)
}

func isQtermPluginKey(key string) bool {
	k := strings.ToLower(strings.TrimSpace(key))
	if k == core.PluginName {
		return true
	}
	name, _, ok := strings.Cut(k, "@")
	return ok && name == core.PluginName
}
