package core

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func writeTestFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
}

func readTestFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func byName(items []ToolItem) map[string]ToolItem {
	out := map[string]ToolItem{}
	for _, it := range items {
		out[it.Name] = it
	}
	return out
}

func TestJSONMCPReadsBothShapes(t *testing.T) {
	dir := t.TempDir()
	std := filepath.Join(dir, "std.json")
	writeTestFile(t, std, `{
  // mine
  "mcpServers": {
    "fs": {"command": "npx", "args": ["-y", "fs"], "env": {"A": "b"}},
    "web": {"type": "sse", "url": "https://x.dev/sse"},
    "off": {"command": "x", "disabled": true},
    "qterm": {"command": "q"},
  }
}`)
	got := byName(JSONMCP{Shape: MCPShapeServers, MCPFiles: MCPFiles{Global: std}}.List())
	if len(got) != 4 || got["off"].Enabled || !got["fs"].Enabled || !got["qterm"].System || got["qterm"].MCP != nil {
		t.Fatalf("%+v", got)
	}
	want := MCPServer{Type: "stdio", Command: "npx", Args: []string{"-y", "fs"}, Env: map[string]string{"A": "b"}}
	if !reflect.DeepEqual(*got["fs"].MCP, want) || got["web"].MCP.Type != "sse" {
		t.Fatalf("%+v", got["fs"].MCP)
	}
	if d := got["fs"].Description; d != "npx …" {
		t.Fatalf("description %q", d)
	}

	typed := filepath.Join(dir, "typed.json")
	writeTestFile(t, typed, `{"mcp": {"a": {"type": "local", "command": ["bun", "x"], "environment": {"K": "v"}, "enabled": false},
"b": {"type": "remote", "url": "https://b.dev"}}}`)
	got = byName(JSONMCP{Shape: MCPShapeTyped, MCPFiles: MCPFiles{Global: typed}}.List())
	if got["a"].Enabled || got["a"].MCP.Command != "bun" || got["a"].MCP.Env["K"] != "v" || got["b"].MCP.URL != "https://b.dev" {
		t.Fatalf("%+v", got)
	}
}

func TestJSONMCPSaveKeepsTheRest(t *testing.T) {
	path := filepath.Join(t.TempDir(), "settings.json")
	writeTestFile(t, path, `{
  // keep me
  "theme": "dark",
  "mcpServers": {
    "fs": {"command": "old", "timeout": 5}
  }
}
`)
	store := JSONMCP{Shape: MCPShapeServers, MCPFiles: MCPFiles{Global: path}}
	err := store.SaveMCP(MCPEdit{Name: "files", PreviousName: "fs", Server: MCPServer{Type: "stdio", Command: "new", Args: []string{"a"}}})
	if err != nil {
		t.Fatal(err)
	}
	body := readTestFile(t, path)
	for _, want := range []string{"// keep me", `"theme": "dark"`, `"timeout": 5`, `"files"`, `"new"`} {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %s in\n%s", want, body)
		}
	}
	if strings.Contains(body, `"fs"`) {
		t.Fatalf("old name kept:\n%s", body)
	}
	if err := store.RemoveMCP("files", MCPScopeUser, ""); err != nil {
		t.Fatal(err)
	}
	if len(store.List()) != 0 || !strings.Contains(readTestFile(t, path), "// keep me") {
		t.Fatal(readTestFile(t, path))
	}
}

func TestJSONMCPMovesBetweenScopes(t *testing.T) {
	dir := t.TempDir()
	global := filepath.Join(dir, "home", "mcp.json")
	project := filepath.Join(dir, "repo")
	writeTestFile(t, global, `{"mcpServers": {"a": {"command": "x"}}}`)
	store := JSONMCP{Shape: MCPShapeServers, MCPFiles: MCPFiles{Global: global, Project: ".tool/mcp.json"}}
	edit := MCPEdit{Name: "a", Scope: MCPScopeProject, PreviousName: "a", PreviousScope: MCPScopeUser, ProjectPath: project,
		Server: MCPServer{Type: "http", URL: "https://a.dev"}}
	if err := store.SaveMCP(edit); err != nil {
		t.Fatal(err)
	}
	if len(store.List()) != 0 || len(store.ListProject(project)) != 1 {
		t.Fatalf("%v %v", store.List(), store.ListProject(project))
	}
	edit.ProjectPath = ""
	if err := store.SaveMCP(edit); err == nil {
		t.Fatal("expected an error without a project")
	}
}

func TestMCPGuards(t *testing.T) {
	dir := t.TempDir()
	stores := map[string]MCPManager{
		"json": JSONMCP{Shape: MCPShapeServers, MCPFiles: MCPFiles{Global: filepath.Join(dir, "a.json")}},
		"toml": TOMLMCP{MCPFiles: MCPFiles{Global: filepath.Join(dir, "a.toml")}, HeadersKey: "http_headers"},
	}
	for name, s := range stores {
		ok := MCPServer{Type: "stdio", Command: "x"}
		for _, bad := range []MCPEdit{{Server: ok}, {Name: "qterm", Server: ok}, {Name: "a"}} {
			if s.SaveMCP(bad) == nil {
				t.Errorf("%s saved %+v", name, bad)
			}
		}
		if s.RemoveMCP("qterm", "", "") == nil {
			t.Errorf("%s removed the bridge", name)
		}
	}
}

const tomlConfig = `model = "m" # note
notes = """
[mcp_servers.fake]
"""

[mcp_servers.fs]
command = "npx"
args = [
  "-y", # yes
  "fs",
]
startup_timeout_sec = 20

[mcp_servers.fs.env]
KEY = "v"

[mcp_servers.fs.tools.read]
approval_mode = "approve"

# the web one
[mcp_servers."my.web"]
url = "https://w.dev/mcp"
http_headers = { "X-A" = "1", B = '2' }
enabled = false

[features]
hooks = true
`

func TestTOMLMCP(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.toml")
	writeTestFile(t, path, tomlConfig)
	store := TOMLMCP{MCPFiles: MCPFiles{Global: path}, HeadersKey: "http_headers"}
	got := byName(store.List())
	if len(got) != 2 {
		t.Fatalf("%+v", got)
	}
	fs := got["fs"].MCP
	if fs.Command != "npx" || !reflect.DeepEqual(fs.Args, []string{"-y", "fs"}) || fs.Env["KEY"] != "v" {
		t.Fatalf("%+v", fs)
	}
	web := got["my.web"]
	if web.Enabled || web.MCP.Type != "http" || web.MCP.Headers["X-A"] != "1" || web.MCP.Headers["B"] != "2" {
		t.Fatalf("%+v", web.MCP)
	}

	if err := store.SaveMCP(MCPEdit{Name: "files", PreviousName: "fs", Server: MCPServer{Type: "stdio", Command: "bun", Env: map[string]string{"K": `a"b`}}}); err != nil {
		t.Fatal(err)
	}
	body := readTestFile(t, path)
	for _, want := range []string{
		"[mcp_servers.files]\ncommand = \"bun\"\nenv = { \"K\" = \"a\\\"b\" }\nstartup_timeout_sec = 20\n",
		"[mcp_servers.files.tools.read]\napproval_mode = \"approve\"\n",
		"[features]\nhooks = true\n", "model = \"m\" # note\n", "[mcp_servers.fake]",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %q in\n%s", want, body)
		}
	}
	got = byName(store.List())
	if got["files"].MCP.Env["K"] != `a"b` || got["fs"].Name != "" {
		t.Fatalf("%+v", got)
	}
	if err := store.RemoveMCP("files", "", ""); err != nil {
		t.Fatal(err)
	}
	if body = readTestFile(t, path); strings.Contains(body, "mcp_servers.files") || !strings.Contains(body, "[features]") || !strings.Contains(body, "# the web one\n[mcp_servers.") {
		t.Fatal(body)
	}
	if err := store.SaveMCP(MCPEdit{Name: "x y", Server: MCPServer{Type: "http", URL: "https://x"}}); err != nil {
		t.Fatal(err)
	}
	if got := byName(store.List()); got["x y"].MCP == nil {
		t.Fatalf("%+v\n%s", got, readTestFile(t, path))
	}
	if store.SaveMCP(MCPEdit{Name: "s", Server: MCPServer{Type: "sse", URL: "https://x"}}) == nil {
		t.Fatal("sse accepted")
	}
}

func TestTOMLMCPRefusesInlineServers(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.toml")
	const src = "[mcp_servers]\na = { command = \"x\" }\n"
	writeTestFile(t, path, src)
	if (TOMLMCP{MCPFiles: MCPFiles{Global: path}}).SaveMCP(MCPEdit{Name: "b", Server: MCPServer{Command: "y"}}) == nil {
		t.Fatal("expected an error")
	}
	if readTestFile(t, path) != src {
		t.Fatal("file changed")
	}
}
