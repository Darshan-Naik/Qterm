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

func TestConnectingLeavesTheUsersSettingsAsWritten(t *testing.T) {
	path := writeSettings(t, `{
  // mine
  "zoom": 1,
  "permissions": {
    "deny": ["Bash(rm:*)"], // never
    "allow": ["Read"]
  },
  "model": "opus"
}
`)
	for range 2 {
		if err := enablePluginKey("qterm@" + localMarketplaceName); err != nil {
			t.Fatal(err)
		}
		if err := ensureQtermPermissions(); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := os.ReadFile(path)
	text := string(got)
	for _, want := range []string{"  // mine\n  \"zoom\": 1,\n", `"deny": ["Bash(rm:*)"], // never`, `"model": "opus"`} {
		if !strings.Contains(text, want) {
			t.Fatalf("lost %q:\n%s", want, text)
		}
	}
	var root map[string]any
	if err := jsonc.Unmarshal(got, &root); err != nil {
		t.Fatal(err)
	}
	if allow := rulesIn(root, "allow"); len(allow) != 1+len(qtermAllowRules()) || allow[0] != "Read" {
		t.Fatalf("allow = %v", allow)
	}
	if st, _ := os.Stat(path); st.Mode().Perm() != 0o600 {
		t.Fatalf("mode = %v", st.Mode())
	}
}

func TestBrokenSettingsAreNotReplaced(t *testing.T) {
	const broken = `{"permissions": {"allow": ["Read"]`
	path := writeSettings(t, broken)
	if enablePluginKey("qterm@x") == nil || ensureQtermPermissions() == nil {
		t.Fatal("wrote over a file it couldn't read")
	}
	if got, _ := os.ReadFile(path); string(got) != broken {
		t.Fatalf("file changed: %s", got)
	}
}
