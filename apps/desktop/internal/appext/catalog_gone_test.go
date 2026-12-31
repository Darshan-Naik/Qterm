package appext

import (
	"os"
	"path/filepath"
	"testing"
)

// One taken out of the catalog stays with those who have it, themes and all.
func TestAnInstallOutlivesItsCatalogEntry(t *testing.T) {
	dir := t.TempDir()
	home := filepath.Join(ExtensionsDir(dir), "dusk")
	if err := os.MkdirAll(home, 0o755); err != nil {
		t.Fatal(err)
	}
	manifest := `{"manifestVersion":1,"id":"dusk","name":"Dusk","version":"1.0.0","capabilities":[],
		"contributes":{"themes":[{"id":"dusk","label":"Dusk","base":"dark","colors":{"background":"#272822"}}]}}`
	if err := os.WriteFile(filepath.Join(home, ManifestFileName), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	persist := &memPersist{records: map[string]Record{
		"dusk": {ID: "dusk", Enabled: true, Source: Source{Kind: "catalog", Location: "dusk", Sha: "old"}, Granted: []string{}},
	}}
	m, err := NewManager(dir, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.catalog, _ = fakeCatalog(t, map[string]string{
		"demo/qterm-extension.json": `{"manifestVersion":1,"id":"demo","name":"Demo","version":"1.0.0","capabilities":[]}`,
	})
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	defer m.Stop()
	m.AutoUpdate()

	list := m.List()
	if len(list) != 1 || list[0].Error != "" || !list[0].Enabled || len(list[0].Contributes.Themes) != 1 {
		t.Fatalf("installed %+v", list)
	}
	if res := m.Update("dusk"); res.Error == "" {
		t.Fatal("updated to something that isn't there")
	}
	if _, err := os.Stat(filepath.Join(home, ManifestFileName)); err != nil {
		t.Fatal(err)
	}
}
