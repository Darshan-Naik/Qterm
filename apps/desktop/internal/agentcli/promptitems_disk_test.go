package agentcli

import (
	"os"
	"path/filepath"
	"testing"
)

func writeFixture(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
}

func skillFixture(name, description string) string {
	return "---\nname: " + name + "\ndescription: " + description + "\n---\nbody\n"
}

func TestListPromptItemsReadsDisk(t *testing.T) {
	home, project := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)

	plugin := filepath.Join(home, "plugins", "draw")
	off := filepath.Join(home, "plugins", "off")
	writeFixture(t, filepath.Join(plugin, "skills", "sketch", "SKILL.md"), skillFixture("sketch", "Sketches"))
	writeFixture(t, filepath.Join(plugin, ".mcp.json"), `{"mcpServers":{"canvas":{"url":"x"}}}`)
	writeFixture(t, filepath.Join(off, "skills", "never", "SKILL.md"), skillFixture("never", "Never"))
	writeFixture(t, filepath.Join(home, ".claude", "plugins", "installed_plugins.json"), `{"plugins":{
		"draw@shop":[{"scope":"user","installPath":"`+plugin+`"}],
		"off@shop":[{"scope":"user","installPath":"`+off+`"}]}}`)
	writeFixture(t, filepath.Join(home, ".claude", "settings.json"), `{"enabledPlugins":{"draw@shop":false,"off@shop":false}}`)
	writeFixture(t, filepath.Join(project, ".claude", "settings.json"), `{"enabledPlugins":{"draw@shop":true}}`)
	writeFixture(t, filepath.Join(home, ".claude", "skills", "tidy", "SKILL.md"), skillFixture("tidy", "Tidies"))
	writeFixture(t, filepath.Join(project, ".claude", "skills", "ship", "SKILL.md"), skillFixture("ship", "Ships"))
	writeFixture(t, filepath.Join(project, ".mcp.json"), `{"mcpServers":{"db":{"command":"db"}}}`)

	writeFixture(t, filepath.Join(home, ".claude.json"), `{"mcpServers":{"mine":{"command":"mine"}}}`)

	got := ListPromptItems("claude", project)
	names := func() (out []string) {
		for _, c := range got.Commands {
			out = append(out, c.Name)
		}
		return
	}()
	want := []string{"draw:sketch", "ship", "tidy"}
	if len(names) != len(want) {
		t.Fatalf("commands = %v, want %v", names, want)
	}
	for i := range want {
		if names[i] != want[i] {
			t.Fatalf("commands = %v, want %v", names, want)
		}
	}
	if len(got.Servers) != 3 || got.Servers[0].Name != "canvas" || got.Servers[1].Name != "db" || got.Servers[2].Name != "mine" {
		t.Fatalf("servers = %+v", got.Servers)
	}
}
