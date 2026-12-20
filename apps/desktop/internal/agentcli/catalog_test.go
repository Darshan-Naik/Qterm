package agentcli

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestCatalogAdaptersAreOptInAndUnique(t *testing.T) {
	seen := map[string]bool{}
	for _, a := range All() {
		if seen[a.ID()] {
			t.Fatalf("duplicate adapter id %q", a.ID())
		}
		seen[a.ID()] = true
	}
	for _, id := range []string{"claude", "codex", "gemini", "grok", "agy", "cursor"} {
		if IsOptIn(id) {
			t.Fatalf("built-in %s should not be opt-in", id)
		}
	}
	for _, id := range []string{"opencode", "pi", "aider"} {
		if !IsOptIn(id) {
			t.Fatalf("catalog %s should be opt-in", id)
		}
	}
	pi, _ := Find("pi")
	if !core.AdapterFeatures(pi).Chat {
		t.Fatalf("pi should have a chat view")
	}
	aider, _ := Find("aider")
	if core.AdapterFeatures(aider).Chat {
		t.Fatalf("aider is terminal only")
	}
}

func TestMCPFileRoundTrip(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "opencode.json")
	if err := os.WriteFile(path, []byte(`{
  // a comment
  "theme": "dark",
  "mcp": { "old": { "type": "remote", "url": "https://x.example/mcp", }, },
}`), 0o644); err != nil {
		t.Fatal(err)
	}
	spec := core.MCPServerSpec{Type: "stdio", Command: "npx", Args: []string{"-y", "srv"}}
	if err := core.SaveMCPServerFile(path, core.MCPShapeMCP, "new", "old", spec); err != nil {
		t.Fatal(err)
	}
	items := core.ReadMCPServersFile(path, core.MCPShapeMCP, "user")
	if len(items) != 1 || items[0].Name != "new" || items[0].Description != "npx …" {
		t.Fatalf("unexpected servers: %+v", items)
	}
	if err := core.RemoveMCPServerFile(path, core.MCPShapeMCP, "new"); err != nil {
		t.Fatal(err)
	}
	if got := core.ReadMCPServersFile(path, core.MCPShapeMCP, "user"); len(got) != 0 {
		t.Fatalf("server not removed: %+v", got)
	}
	b, _ := os.ReadFile(path)
	if !strings.Contains(string(b), `"theme": "dark"`) {
		t.Fatalf("other keys lost: %s", b)
	}
}
