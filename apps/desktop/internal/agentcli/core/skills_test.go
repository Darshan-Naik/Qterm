package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseFrontmatterFoldedAndMultiline(t *testing.T) {
	md := "---\nname: demo\ndescription: >-\n  First line\n  second line.\nother: |\n  keep\nlong: starts here\n  and continues\nmetadata:\n  version: 1.2.0\n---\nbody"
	fm := ParseFrontmatter(md)
	if fm["name"] != "demo" {
		t.Fatalf("name %q", fm["name"])
	}
	if fm["description"] != "First line second line." {
		t.Fatalf("description %q", fm["description"])
	}
	if fm["long"] != "starts here and continues" {
		t.Fatalf("long %q", fm["long"])
	}
	if fm["metadata.version"] != "1.2.0" {
		t.Fatalf("nested %q", fm["metadata.version"])
	}
	if got := ParseFrontmatter("---\r\ndescription: \"quoted\"\r\n---\r\n")["description"]; got != "quoted" {
		t.Fatalf("crlf/quoted %q", got)
	}
	if len(ParseFrontmatter("no header")) != 0 {
		t.Fatal("expected empty")
	}
}

func TestReadSkillsDir(t *testing.T) {
	dir := t.TempDir()
	mk := func(name, body string) {
		_ = os.MkdirAll(filepath.Join(dir, name), 0o755)
		_ = os.WriteFile(filepath.Join(dir, name, "SKILL.md"), []byte(body), 0o644)
	}
	mk("b-skill", "---\nname: Beta\ndescription: b\n---\n")
	mk("a-skill", "---\ndescription: a\n---\n")
	mk("_hidden", "---\nname: x\n---\n")
	_ = os.MkdirAll(filepath.Join(dir, "empty"), 0o755)
	items := ReadSkillsDir(dir, SkillOptions{Scope: "user"})
	if len(items) != 2 || items[0].Name != "Beta" || items[1].Name != "a-skill" {
		t.Fatalf("got %+v", items)
	}
	if items[1].Scope != "user" || items[1].Kind != ToolKindSkill {
		t.Fatalf("fields %+v", items[1])
	}
}
