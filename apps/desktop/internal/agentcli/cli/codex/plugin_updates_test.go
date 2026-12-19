package codex

import (
	"testing"
)

func TestCodexPluginUpdates(t *testing.T) {
	installed := parseCodexInstalled(`noise {"installed":[
		{"pluginId":"a@mk","marketplaceName":"mk","version":"1.0.0","source":{"path":"/m/mk/plugins/a"}},
		{"pluginId":"b@mk","marketplaceName":"mk","version":"2.0.0","source":{"path":"/m/mk/plugins/b"}},
		{"pluginId":"c@local","marketplaceName":"local","version":"1.0.0","source":{"path":"/l/c"}},
		{"pluginId":"d@mk","marketplaceName":"mk","version":"1.0.0","source":{"path":"/elsewhere/d"}}
	]}`)
	roots := parseCodexGitMarketplaces(`{"marketplaces":[
		{"name":"mk","root":"/m/mk","marketplaceSource":{"sourceType":"git"}},
		{"name":"local","root":"/l","marketplaceSource":{"sourceType":"local"}}
	]}`)
	fetched := 0
	files := map[string]string{
		"/m/mk|plugins/a/.codex-plugin/plugin.json":  `{"version":"1.2.0"}`,
		"/m/mk|plugins/b/.claude-plugin/plugin.json": `{"version":"2.0.0"}`,
	}
	got := codexPluginUpdates(installed, roots, func(string) { fetched++ }, func(root, rel string) []byte {
		if b, ok := files[root+"|"+rel]; ok {
			return []byte(b)
		}
		return nil
	})
	if fetched != 1 {
		t.Fatalf("fetched %d roots", fetched)
	}
	if len(got) != 2 || got[0].Ref != "a@mk" || !got[0].UpdateAvailable || got[0].LatestVersion != "1.2.0" || got[1].Ref != "b@mk" || got[1].UpdateAvailable {
		t.Fatalf("got %+v", got)
	}
}
