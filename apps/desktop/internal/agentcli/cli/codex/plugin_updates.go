package codex

import (
	"encoding/json"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// Is there a newer version of an installed plugin? Codex runs a plugin
// straight from its marketplace's snapshot and keeps no separate install
// record, so locally the two always agree. Only the remote a git marketplace
// was cloned from can say a newer one exists: fetch it (remote refs only)
// and read the plugin's manifest at the upstream branch. Local marketplaces
// have no remote and are skipped.

var codexPluginManifests = []string{".codex-plugin/plugin.json", ".claude-plugin/plugin.json"}

type codexInstalledPlugin struct {
	PluginID        string `json:"pluginId"`
	MarketplaceName string `json:"marketplaceName"`
	Version         string `json:"version"`
	Source          struct {
		Path string `json:"path"`
	} `json:"source"`
}

type codexMarketplace struct {
	Name              string `json:"name"`
	Root              string `json:"root"`
	MarketplaceSource struct {
		SourceType string `json:"sourceType"`
	} `json:"marketplaceSource"`
}

func parseCodexInstalled(raw string) []codexInstalledPlugin {
	var wrap struct {
		Installed []codexInstalledPlugin `json:"installed"`
	}
	if json.Unmarshal([]byte(core.ExtractJSON(raw)), &wrap) != nil {
		return nil
	}
	return wrap.Installed
}

func parseCodexGitMarketplaces(raw string) map[string]string {
	var wrap struct {
		Marketplaces []codexMarketplace `json:"marketplaces"`
	}
	out := map[string]string{}
	if json.Unmarshal([]byte(core.ExtractJSON(raw)), &wrap) != nil {
		return out
	}
	for _, m := range wrap.Marketplaces {
		if m.MarketplaceSource.SourceType == "git" && m.Name != "" && m.Root != "" {
			out[m.Name] = m.Root
		}
	}
	return out
}

// pluginSubdir is where a plugin sits inside its marketplace clone; ok is
// false when its path is outside the clone.
func pluginSubdir(root, path string) (string, bool) {
	rel, err := filepath.Rel(root, path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	if rel == "." {
		return "", true
	}
	return filepath.ToSlash(rel), true
}

func manifestVersionAt(show func(rel string) []byte, subdir string) string {
	prefix := ""
	if subdir != "" {
		prefix = subdir + "/"
	}
	for _, m := range codexPluginManifests {
		var parsed struct {
			Version string `json:"version"`
		}
		if json.Unmarshal(show(prefix+m), &parsed) == nil && strings.TrimSpace(parsed.Version) != "" {
			return strings.TrimSpace(parsed.Version)
		}
	}
	return ""
}

func codexPluginUpdates(installed []codexInstalledPlugin, roots map[string]string, fetch func(root string), show func(root, rel string) []byte) []core.PluginUpdate {
	if len(roots) == 0 {
		return nil
	}
	var wg sync.WaitGroup
	for _, root := range roots {
		wg.Add(1)
		go func(root string) {
			defer wg.Done()
			fetch(root)
		}(root)
	}
	wg.Wait()

	out := []core.PluginUpdate{}
	for _, p := range installed {
		root := roots[p.MarketplaceName]
		if p.PluginID == "" || root == "" || p.Source.Path == "" || !core.ComparableVersion(p.Version) || core.IsQtermToolID(p.PluginID) {
			continue
		}
		subdir, ok := pluginSubdir(root, p.Source.Path)
		if !ok {
			continue
		}
		latest := manifestVersionAt(func(rel string) []byte { return show(root, rel) }, subdir)
		if latest == "" {
			continue
		}
		out = append(out, core.PluginUpdate{Ref: p.PluginID, LatestVersion: latest, UpdateAvailable: core.VersionNewer(latest, p.Version)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Ref < out[j].Ref })
	return out
}

func (adapter) CheckPluginUpdates() ([]core.PluginUpdate, error) {
	bin, err := core.FirstBinary("codex")
	if err != nil {
		return nil, err
	}
	var installedRaw, marketsRaw string
	var installedErr error
	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		installedRaw, installedErr = core.RunCLI(core.DefaultToolsTimeout, bin, "plugin", "list", "--json")
	}()
	go func() {
		defer wg.Done()
		marketsRaw, _ = core.RunCLI(core.DefaultToolsTimeout, bin, "plugin", "marketplace", "list", "--json")
	}()
	wg.Wait()
	if installedErr != nil {
		return nil, installedErr
	}
	return codexPluginUpdates(parseCodexInstalled(installedRaw), parseCodexGitMarketplaces(marketsRaw), core.GitFetch,
		func(root, rel string) []byte { return core.GitShowAt(root, "@{u}", rel) }), nil
}

func (adapter) RefreshMarketplaces() error {
	bin, err := core.FirstBinary("codex")
	if err != nil {
		return err
	}
	_, err = core.RunCLI(5*time.Minute, bin, "plugin", "marketplace", "upgrade")
	return err
}
