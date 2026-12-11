package appext

import (
	"os"
	"path/filepath"
	"testing"
)

type memPersist struct {
	records map[string]Record
}

func (p *memPersist) ListRecords() []Record {
	out := make([]Record, 0, len(p.records))
	for _, r := range p.records {
		out = append(out, r)
	}
	return out
}
func (p *memPersist) PutRecord(r Record) {
	if p.records == nil {
		p.records = map[string]Record{}
	}
	p.records[r.ID] = r
}
func (p *memPersist) UpdateRecord(id string, mutate func(*Record)) {
	r, ok := p.records[id]
	if !ok {
		return
	}
	mutate(&r)
	p.records[id] = r
}
func (p *memPersist) RemoveRecord(id string) { delete(p.records, id) }

func TestManagerStartSyncsBuiltins(t *testing.T) {
	dir := t.TempDir()
	persist := &memPersist{records: map[string]Record{}}
	m, err := NewManager(dir, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	defer m.Stop()

	list := m.List()
	if len(list) < 5 {
		t.Fatalf("expected at least 5 builtins, got %d: %+v", len(list), list)
	}
	found := map[string]bool{}
	for _, info := range list {
		found[info.ID] = true
		if info.Source.Kind != "builtin" {
			t.Fatalf("%s source kind %q", info.ID, info.Source.Kind)
		}
	}
	for _, id := range []string{"agent-activity", "pull-requests", "system-usage"} {
		if !found[id] {
			t.Fatalf("missing builtin %s", id)
		}
	}
	base := m.AssetBase()
	if base.BaseURL == "" || base.Token == "" {
		t.Fatalf("asset server not started: %+v", base)
	}
}

func TestStageAndInstallFolder(t *testing.T) {
	src := t.TempDir()
	manifest := `{
  "manifestVersion": 1,
  "id": "demo-ext",
  "name": "Demo",
  "version": "0.1.0",
  "author": "Qterm",
  "capabilities": [],
  "contributes": {
    "panels": [{ "id": "main", "title": "Demo", "entry": "index.html" }]
  }
}`
	if err := os.WriteFile(filepath.Join(src, ManifestFileName), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(src, "index.html"), []byte("<html></html>"), 0o644); err != nil {
		t.Fatal(err)
	}

	data := t.TempDir()
	persist := &memPersist{records: map[string]Record{}}
	m, err := NewManager(data, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	defer m.Stop()

	res := m.Install(InstallFolder, src)
	if !res.OK {
		t.Fatalf("install failed: %s", res.Error)
	}
	if res.Extension == nil || res.Extension.ID != "demo-ext" {
		t.Fatalf("install info: %+v", res.Extension)
	}
	if err := m.Uninstall("demo-ext"); err != nil {
		t.Fatal(err)
	}
}
