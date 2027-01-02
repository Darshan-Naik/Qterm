package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/jsonc"
)

func writeSettings(t *testing.T, body string) string {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	path := settingsJSON()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestDisconnectingLeavesTheUsersSettingsAsWritten(t *testing.T) {
	path := writeSettings(t, `{
  // mine
  "zoom": 1,
  "permissions": {
    "deny": ["Bash(rm:*)"], // never
    "allow": ["Read", "mcp__plugin_qterm_qterm", "mcp__qterm__*", "Skill(qterm-terminal)"]
  },
  "enabledPlugins": {"qterm@local": true, "mine@local": true},
  "model": "opus"
}
`)
	for range 2 {
		if err := disablePluginKey("qterm@" + localMarketplaceName); err != nil {
			t.Fatal(err)
		}
		if err := removeQtermPermissions(); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := os.ReadFile(path)
	text := string(got)
	for _, want := range []string{"  // mine\n  \"zoom\": 1,\n", `"deny": ["Bash(rm:*)"], // never`, `"model": "opus"`, `"mine@local": true`} {
		if !strings.Contains(text, want) {
			t.Fatalf("lost %q:\n%s", want, text)
		}
	}
	var root map[string]any
	if err := jsonc.Unmarshal(got, &root); err != nil {
		t.Fatal(err)
	}
	if allow := rulesIn(root, "allow"); len(allow) != 1 || allow[0] != "Read" || strings.Contains(text, "qterm") {
		t.Fatalf("still there:\n%s", text)
	}
	if st, _ := os.Stat(path); st.Mode().Perm() != 0o600 {
		t.Fatalf("mode = %v", st.Mode())
	}
}

func TestBrokenSettingsAreNotReplaced(t *testing.T) {
	const broken = `{"permissions": {"allow": ["Read"]`
	path := writeSettings(t, broken)
	if removeQtermPermissions() == nil {
		t.Fatal("wrote over a file it couldn't read")
	}
	if got, _ := os.ReadFile(path); string(got) != broken {
		t.Fatalf("file changed: %s", got)
	}
}
