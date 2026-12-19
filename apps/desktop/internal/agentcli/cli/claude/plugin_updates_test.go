package claude

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

func writeTestFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestCheckPluginUpdates(t *testing.T) {
	dir := t.TempDir()
	mkt := filepath.Join(dir, "marketplaces", "acme")
	installed := filepath.Join(dir, "installed_plugins.json")
	known := filepath.Join(dir, "known_marketplaces.json")
	writeTestFile(t, installed, `{"version":2,"plugins":{
		"inline@acme":[{"scope":"project","version":"9.9.9"},{"scope":"user","version":"1.0.0"}],
		"manifest@acme":[{"scope":"user","version":"2.0.0"}],
		"remote@acme":[{"scope":"user","version":"1.0.0"}],
		"nover@acme":[{"scope":"user","version":"unknown"}],
		"gone@other":[{"scope":"user","version":"1.0.0"}]
	}}`)
	writeTestFile(t, known, `{"acme":{"installLocation":"`+mkt+`"}}`)
	writeTestFile(t, filepath.Join(mkt, ".claude-plugin", "marketplace.json"), `{"plugins":[
		{"name":"inline","version":"1.1.0","source":"./plugins/inline"},
		{"name":"manifest","source":{"source":"local","path":"./plugins/manifest"}},
		{"name":"remote","source":{"source":"url","url":"https://example.test/x.git"}},
		{"name":"nover","version":"3.0.0"}
	]}`)
	writeTestFile(t, filepath.Join(mkt, "plugins", "manifest", ".claude-plugin", "plugin.json"), `{"version":"2.0.0"}`)

	got := checkPluginUpdates(installed, known, core.MarketplaceReader)
	want := []core.PluginUpdate{
		{Ref: "inline@acme", LatestVersion: "1.1.0", UpdateAvailable: true},
		{Ref: "manifest@acme", LatestVersion: "2.0.0", UpdateAvailable: false},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %+v, want %+v", got[i], want[i])
		}
	}
}
