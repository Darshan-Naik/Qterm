package claude

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// Is there a newer version of an installed plugin? Claude records what it
// installed in installed_plugins.json, and each marketplace's catalog
// (.claude-plugin/marketplace.json) says what it offers now, inline or in
// the plugin's own manifest. A marketplace that is a git clone is read at
// its upstream branch after a fetch, so a stale snapshot doesn't hide a
// release; others are read from disk.

const (
	pluginCatalog  = ".claude-plugin/marketplace.json"
	pluginManifest = ".claude-plugin/plugin.json"
)

type installedPluginRecord struct {
	Scope       string `json:"scope"`
	InstallPath string `json:"installPath"`
	Version     string `json:"version"`
	InstalledAt string `json:"installedAt"`
	LastUpdated string `json:"lastUpdated"`
}

func knownMarketplacesJSON() string { return filepath.Join(pluginsDir(), "known_marketplaces.json") }

var pluginScopeRank = map[string]int{"user": 0, "managed": 1, "local": 2, "project": 3}

func scopeRank(s string) int {
	if r, ok := pluginScopeRank[s]; ok {
		return r
	}
	return 4
}

func recordTime(r installedPluginRecord) time.Time {
	for _, s := range []string{r.LastUpdated, r.InstalledAt} {
		if t, err := time.Parse(time.RFC3339, s); err == nil {
			return t
		}
	}
	return time.Time{}
}

// effectiveRecord is the install a plugin key stands for: a plugin can be
// installed at several scopes, and the app manages the user one, so that
// wins; then the newest version, then the latest touched.
func effectiveRecord(list []installedPluginRecord) (installedPluginRecord, bool) {
	if len(list) == 0 {
		return installedPluginRecord{}, false
	}
	sorted := append([]installedPluginRecord(nil), list...)
	sort.SliceStable(sorted, func(i, j int) bool {
		a, b := sorted[i], sorted[j]
		if ra, rb := scopeRank(a.Scope), scopeRank(b.Scope); ra != rb {
			return ra < rb
		}
		if a.Version != b.Version {
			return core.VersionNewer(a.Version, b.Version)
		}
		return recordTime(a).After(recordTime(b))
	})
	return sorted[0], true
}

func readInstalledPlugins(path string) map[string]installedPluginRecord {
	var file struct {
		Plugins map[string][]installedPluginRecord `json:"plugins"`
	}
	b, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(b, &file) != nil {
		return nil
	}
	out := map[string]installedPluginRecord{}
	for key, list := range file.Plugins {
		if r, ok := effectiveRecord(list); ok {
			out[key] = r
		}
	}
	return out
}

func readMarketplaceRoots(path string) map[string]string {
	var file map[string]struct {
		InstallLocation string `json:"installLocation"`
	}
	b, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(b, &file) != nil {
		return nil
	}
	out := map[string]string{}
	for name, m := range file {
		if m.InstallLocation != "" {
			out[name] = m.InstallLocation
		}
	}
	return out
}

type catalogPlugin struct {
	Name    string          `json:"name"`
	Version string          `json:"version"`
	Source  json.RawMessage `json:"source"`
}

// catalogLatest is the version a catalog entry offers: inline, or from the
// manifest at its local path. Entries sourced from another repo are skipped.
func catalogLatest(p catalogPlugin, read core.SnapshotReader) string {
	if v := strings.TrimSpace(p.Version); v != "" {
		return v
	}
	local := ""
	var s string
	if json.Unmarshal(p.Source, &s) == nil {
		local = s
	} else {
		var obj struct {
			URL  string `json:"url"`
			Repo string `json:"repo"`
			Path string `json:"path"`
		}
		if json.Unmarshal(p.Source, &obj) == nil && obj.URL == "" && obj.Repo == "" {
			local = obj.Path
		}
	}
	if local == "" {
		return ""
	}
	var manifest struct {
		Version string `json:"version"`
	}
	if json.Unmarshal(read(strings.TrimRight(local, "/")+"/"+pluginManifest), &manifest) != nil {
		return ""
	}
	return strings.TrimSpace(manifest.Version)
}

// marketplaceOffers maps plugin name to the version the marketplace offers,
// for the names asked about only.
func marketplaceOffers(read core.SnapshotReader, names map[string]bool) map[string]string {
	var catalog struct {
		Plugins []catalogPlugin `json:"plugins"`
	}
	out := map[string]string{}
	if json.Unmarshal(read(pluginCatalog), &catalog) != nil {
		return out
	}
	for _, p := range catalog.Plugins {
		if !names[p.Name] {
			continue
		}
		if v := catalogLatest(p, read); v != "" {
			out[p.Name] = v
		}
	}
	return out
}

func checkPluginUpdates(installedPath, marketplacesPath string, reader func(root string) core.SnapshotReader) []core.PluginUpdate {
	installed := readInstalledPlugins(installedPath)
	if len(installed) == 0 {
		return nil
	}
	wanted := map[string]map[string]bool{}
	for key := range installed {
		at := strings.LastIndex(key, "@")
		if at <= 0 {
			continue
		}
		mkt := key[at+1:]
		if wanted[mkt] == nil {
			wanted[mkt] = map[string]bool{}
		}
		wanted[mkt][key[:at]] = true
	}
	roots := readMarketplaceRoots(marketplacesPath)
	offers := map[string]map[string]string{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	for mkt, names := range wanted {
		root := roots[mkt]
		if root == "" {
			continue
		}
		wg.Add(1)
		go func(mkt, root string, names map[string]bool) {
			defer wg.Done()
			got := marketplaceOffers(reader(root), names)
			mu.Lock()
			offers[mkt] = got
			mu.Unlock()
		}(mkt, root, names)
	}
	wg.Wait()

	out := []core.PluginUpdate{}
	for key, rec := range installed {
		at := strings.LastIndex(key, "@")
		// The app's own plugin is kept current by Connect, not here.
		if at <= 0 || !core.ComparableVersion(rec.Version) || core.IsQtermToolID(key) {
			continue
		}
		latest := offers[key[at+1:]][key[:at]]
		if latest == "" {
			continue
		}
		out = append(out, core.PluginUpdate{
			Ref:             key,
			LatestVersion:   latest,
			UpdateAvailable: core.VersionNewer(latest, rec.Version),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Ref < out[j].Ref })
	return out
}

func (adapter) CheckPluginUpdates() ([]core.PluginUpdate, error) {
	return checkPluginUpdates(installedPluginsJSON(), knownMarketplacesJSON(), core.MarketplaceReader), nil
}

func (adapter) RefreshMarketplaces() error {
	bin, err := core.FirstBinary("claude")
	if err != nil {
		return err
	}
	_, err = core.RunCLI(5*time.Minute, bin, "plugin", "marketplace", "update")
	return err
}
