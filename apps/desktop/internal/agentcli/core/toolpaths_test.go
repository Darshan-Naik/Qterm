package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFillToolPaths(t *testing.T) {
	root := t.TempDir()
	skill := filepath.Join(root, "skills", "review")
	if err := os.MkdirAll(skill, 0o755); err != nil {
		t.Fatal(err)
	}
	md := filepath.Join(skill, "SKILL.md")
	config := filepath.Join(root, "mcp.json")
	for _, f := range []string{md, config} {
		if err := os.WriteFile(f, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	items := []ToolItem{
		{Name: "review", Kind: ToolKindSkill, Source: skill},
		{Name: "kit", Kind: ToolKindPlugin, Source: "a-marketplace", Path: root, Skills: []ToolPart{{Name: "review"}, {Name: "gone"}}},
		{Name: "server", Kind: ToolKindMCP, Source: config},
		{Name: "market", Kind: ToolKindMarketplace, Source: "owner/repo"},
		{Name: "missing", Kind: ToolKindPlugin, Source: filepath.Join(root, "nowhere")},
		{Name: "offered", Kind: ToolKindPlugin, Source: root, Available: true},
	}
	FillToolPaths(items)
	for i, want := range []string{md, root, config, "", "", ""} {
		if items[i].Path != want {
			t.Errorf("%s: path %q, want %q", items[i].Name, items[i].Path, want)
		}
	}
	if got := items[1].Skills; got[0].Path != md || got[1].Path != "" {
		t.Errorf("skills %+v", got)
	}
}
