package fsx

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func writeTree(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for rel, body := range files {
		p := filepath.Join(root, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

// ripgrep's list must match the Go walk it replaces (symlinks aside).
func TestRipgrepListMatchesWalk(t *testing.T) {
	if ripgrepPath(t.TempDir()) == "" {
		t.Skip("no rg")
	}
	root := t.TempDir()
	writeTree(t, root, map[string]string{
		".gitignore":              "*.log\nout/\n",
		".env.example":            "",
		"a.go":                    "",
		"debug.log":               "",
		"out/x.js":                "",
		"node_modules/p/index.js": "",
		"src/b.ts":                "",
		"src/.gitignore":          "gen/\n",
		"src/gen/c.ts":            "",
		"src/deep/d.ts":           "",
	})
	got, ok := ripgrepListFiles(root, skipDirsFor(root), 1000)
	if !ok {
		t.Fatal("rg did not run")
	}
	want := walkProjectFiles(root, 1000)
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("rg %v\nwalk %v", got, want)
	}
	if capped, _ := ripgrepListFiles(root, skipDirsFor(root), 2); len(capped) != 2 {
		t.Fatalf("cap: %v", capped)
	}
}

func TestRipgrepListIncludesSymlinkedFiles(t *testing.T) {
	if ripgrepPath(t.TempDir()) == "" {
		t.Skip("no rg")
	}
	root := t.TempDir()
	writeTree(t, root, map[string]string{"CLAUDE.md": "x"})
	if err := os.Symlink("CLAUDE.md", filepath.Join(root, "AGENTS.md")); err != nil {
		t.Skip(err)
	}
	got, _ := ripgrepListFiles(root, skipDirsFor(root), 100)
	if !reflect.DeepEqual(got, []string{"AGENTS.md", "CLAUDE.md"}) {
		t.Fatalf("got %v", got)
	}
}

func TestRipgrepListFallsBackWithoutRg(t *testing.T) {
	if _, ok := ripgrepListFiles(filepath.Join(t.TempDir(), "missing"), nil, 10); ok {
		// A missing root is rg failing outright (code 2, nothing listed).
		t.Fatal("expected a fallback")
	}
}
