package agy

import (
	"qterm/internal/agentcli/core"
	"testing"
)

func TestParsePluginJSON(t *testing.T) {
	raw := `{
  "imports": [
    {
      "name": "qterm",
      "source": "antigravity",
      "importedAt": "2026-08-23T07:37:54Z",
      "components": ["skills", "mcpServers", "hooks"]
    }
  ]
}`
	items := parsePluginList(raw)
	if len(items) != 1 {
		t.Fatalf("got %d items: %+v", len(items), items)
	}
	if items[0].ID != "qterm" || items[0].Name != "qterm" {
		t.Fatalf("unexpected item: %+v", items[0])
	}
	if !items[0].Enabled {
		t.Fatal("expected enabled")
	}
	if !items[0].System {
		t.Fatal("expected system qterm")
	}
}

func TestParsePluginLinesSkipsJSON(t *testing.T) {
	raw := "{\n  \"imports\":\n  \"name\":\n  qterm enabled\n}"
	items := parsePluginLines(raw)
	if len(items) != 1 || items[0].ID != "qterm" {
		t.Fatalf("got %+v", items)
	}
}

func TestSkillFrontmatterFolded(t *testing.T) {
	md := "---\nname: x\ndescription: >-\n  Folded\n  text\n---\n"
	if got := skillFrontmatterFrom(md, "description"); got != "Folded text" {
		t.Fatalf("got %q", got)
	}
}

func TestDeleteProjectSkillRejectsOtherPaths(t *testing.T) {
	if err := deleteProjectSkill("/tmp/somewhere/skills/x"); err == nil {
		t.Fatal("expected refusal outside a project skills dir")
	}
	if err := deleteUserSkill("../etc"); err == nil {
		t.Fatal("expected refusal for path-like id")
	}
}

func TestReadMCPServers(t *testing.T) {
	path := t.TempDir() + "/mcp_config.json"
	_ = writeFile(path, `{"mcpServers":{"web":{"serverUrl":"https://x"},"local":{"command":"node","args":["a"],"disabled":true}}}`)
	items := core.JSONMCP{MCPFiles: core.MCPFiles{Global: path}, Shape: core.MCPShapeServers, URLKey: "serverUrl"}.List()
	if len(items) != 2 || items[0].Name != "local" || items[0].Enabled || items[1].Description != "http · https://x" {
		t.Fatalf("got %+v", items)
	}
}
