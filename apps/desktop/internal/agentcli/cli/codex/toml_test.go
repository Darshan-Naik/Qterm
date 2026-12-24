package codex

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConnectingTwiceLeavesTheConfigAlone(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("CODEX_HOME", "")
	path := configToml()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	const mine = "model = \"gpt\" # mine\n\n[mcp_servers.qterm]\ncommand = \"old\"\n\n[mcp_servers.docs]\nargs = [\n  \"a\",\n]\n"
	if err := os.WriteFile(path, []byte(mine), 0o600); err != nil {
		t.Fatal(err)
	}
	connect := func() string {
		t.Helper()
		for _, err := range []error{ensurePersonalMarketplaceRegistered("home"), ensureQtermMCPApproval("home"), removeMCPToml()} {
			if err != nil {
				t.Fatal(err)
			}
		}
		b, _ := os.ReadFile(path)
		return string(b)
	}
	first := connect()
	for _, want := range []string{"model = \"gpt\" # mine\n", "[mcp_servers.docs]\nargs = [\n  \"a\",\n]\n", "hooks = true", "[marketplaces.home]", "[plugins.\"qterm@home\".mcp_servers.qterm]"} {
		if !strings.Contains(first, want) {
			t.Fatalf("missing %q:\n%s", want, first)
		}
	}
	if strings.Contains(first, "command = \"old\"") {
		t.Fatalf("own server entry left:\n%s", first)
	}
	if second := connect(); second != first {
		t.Fatalf("a second connect changed it:\n%s", second)
	}
	if err := disablePlugin("home"); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(path); strings.Contains(string(b), "qterm@home") {
		t.Fatalf("plugin tables left:\n%s", b)
	}
}
