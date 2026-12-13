package appext

import (
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
)

func TestExtractBuiltinsRefreshesShippedCopy(t *testing.T) {
	dir := t.TempDir()
	src := fstest.MapFS{
		"builtins/kept/qterm-extension.json": {Data: []byte(`{"id":"kept"}`)},
	}
	dest := filepath.Join(dir, "app-extension-builtins")
	// A previous version shipped "gone" and an older "kept".
	for path, body := range map[string]string{
		"gone/qterm-extension.json": `{"id":"gone"}`,
		"kept/qterm-extension.json": `{"id":"kept","old":true}`,
	} {
		target := filepath.Join(dest, path)
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := ExtractBuiltins(dir, src); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dest, "gone")); !os.IsNotExist(err) {
		t.Fatalf("expected the unshipped folder to go, got %v", err)
	}
	got, err := os.ReadFile(filepath.Join(dest, "kept", "qterm-extension.json"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != `{"id":"kept"}` {
		t.Fatalf("expected the shipped manifest, got %s", got)
	}
}
