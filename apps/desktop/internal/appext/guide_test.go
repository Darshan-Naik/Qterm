package appext

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGuideCoversTheHostAPI(t *testing.T) {
	h := NewHost(NewRegistry(nil), t.TempDir(), nil, nil)
	for _, m := range h.Methods() {
		if !strings.Contains(Guide, "`"+m.Name+"`") {
			t.Errorf("the guide doesn't mention %s", m.Name)
		}
	}
	for _, c := range Capabilities {
		if !strings.Contains(Guide, "`"+c+"`") {
			t.Errorf("the guide doesn't mention %s", c)
		}
	}
}

func TestStarterIsAValidExtension(t *testing.T) {
	dir, err := WriteStarter(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m, err := Validate(dir)
	if err != nil || len(m.Warnings) > 0 {
		t.Fatalf("%v %v", err, m.Warnings)
	}
}

// catalogDir is apps/extensions, beside this app in the repo.
const catalogDir = "../../../extensions"

func TestCatalogExtensionsAreValid(t *testing.T) {
	entries, err := os.ReadDir(catalogDir)
	if err != nil {
		t.Skip("not in the repo")
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		m, err := Validate(filepath.Join(catalogDir, e.Name()))
		if err != nil || len(m.Warnings) > 0 {
			t.Errorf("%s: %v %v", e.Name(), err, m.Warnings)
		}
		if m.ID != e.Name() {
			t.Errorf("%s has the id %q", e.Name(), m.ID)
		}
		files, bytes := 0, int64(0)
		_ = filepath.WalkDir(filepath.Join(catalogDir, e.Name()), func(_ string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				files++
				if info, err := d.Info(); err == nil {
					bytes += info.Size()
				}
			}
			return nil
		})
		if files > catalogMaxFiles || bytes > catalogMaxBytes {
			t.Errorf("%s is too much to install: %d files, %d bytes", e.Name(), files, bytes)
		}
	}
}

func TestBuiltinsMatchTheCatalog(t *testing.T) {
	if _, err := os.Stat(catalogDir); err != nil {
		t.Skip("not in the repo")
	}
	err := filepath.WalkDir("builtins", func(path string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, _ := filepath.Rel("builtins", path)
		shipped, _ := os.ReadFile(path)
		listed, err := os.ReadFile(filepath.Join(catalogDir, rel))
		if err != nil || string(listed) != string(shipped) {
			t.Errorf("%s isn't what apps/extensions holds", rel)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
