package appext

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type memPersist struct {
	records map[string]Record
	paused  bool
}

func (p *memPersist) Paused() bool      { return p.paused }
func (p *memPersist) SetPaused(on bool) { p.paused = on }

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

func TestManagerStartKeepsBuiltinInstallsWithoutAddingAny(t *testing.T) {
	dir := t.TempDir()
	persist := &memPersist{records: map[string]Record{
		"agent-activity": {ID: "agent-activity", Enabled: true, Source: Source{Kind: "builtin", Location: "agent-activity"}, Granted: []string{}},
		"gone":           {ID: "gone", Enabled: true, Source: Source{Kind: "builtin", Location: "gone"}},
	}}
	m, err := NewManager(dir, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	defer m.Stop()

	list := m.List()
	if len(list) != 1 || list[0].ID != "agent-activity" {
		t.Fatalf("expected only the existing builtin install, got %+v", list)
	}
	// Grants are never widened silently: what the manifest asks for waits.
	if len(list[0].Granted) != 0 || len(list[0].Pending) == 0 {
		t.Fatalf("granted %v pending %v", list[0].Granted, list[0].Pending)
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

	var asked []ConsentRequest
	m.Confirm = func(req ConsentRequest) bool {
		asked = append(asked, req)
		return false
	}
	res := m.Install(InstallRequest{Kind: InstallFolder, Location: src})
	if !res.OK || res.Installed || len(m.List()) != 0 {
		t.Fatalf("declined install went ahead: %+v", res)
	}
	m.Confirm = func(req ConsentRequest) bool {
		asked = append(asked, req)
		return true
	}
	res = m.Install(InstallRequest{Kind: InstallFolder, Location: src, Origin: OriginAgent})
	if !res.OK || !res.Installed {
		t.Fatalf("install failed: %s", res.Error)
	}
	if len(asked) != 2 || asked[1].Origin != OriginAgent || asked[1].Source.Kind != "folder" {
		t.Fatalf("consent asked %+v", asked)
	}
	if res.Extension == nil || res.Extension.ID != "demo-ext" {
		t.Fatalf("install info: %+v", res.Extension)
	}
	if err := m.Uninstall("demo-ext"); err != nil {
		t.Fatal(err)
	}
}

func TestAutoUpdateKeepsGrantsAndAsksNothing(t *testing.T) {
	src := t.TempDir()
	writeManifest := func(caps string) {
		m := `{"manifestVersion":1,"id":"auto-ext","name":"Auto","version":"2.0.0","capabilities":` + caps + `}`
		if err := os.WriteFile(filepath.Join(src, ManifestFileName), []byte(m), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	writeManifest(`["git:read","files:read"]`)
	data := t.TempDir()
	persist := &memPersist{records: map[string]Record{
		"auto-ext": {ID: "auto-ext", Enabled: false, Source: Source{Kind: "catalog", Location: "auto-ext", Sha: "old"}, Granted: []string{"git:read"}},
	}}
	m, err := NewManager(data, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.Confirm = func(ConsentRequest) bool {
		t.Fatal("an auto-update must not ask")
		return false
	}
	res := m.Install(InstallRequest{Kind: InstallFolder, Location: src, Origin: OriginAuto})
	if !res.Installed {
		t.Fatalf("auto-update did not install: %+v", res)
	}
	info := m.Registry().InfoOf("auto-ext")
	if info.Enabled || len(info.Granted) != 1 || len(info.Pending) != 1 || info.Pending[0] != "files:read" {
		t.Fatalf("auto-update changed grants: %+v", info)
	}
	// Something the user installed another way isn't the updater's to replace.
	persist.records["auto-ext"] = Record{ID: "auto-ext", Source: Source{Kind: "zip", Location: "x"}}
	m.Registry().persist.(*cachedPersist).drop()
	if res := m.Install(InstallRequest{Kind: InstallFolder, Location: src, Origin: OriginAuto}); res.Installed {
		t.Fatal("auto-update replaced a non-catalog install")
	}
}

func TestConsentTextListsEverything(t *testing.T) {
	c := ConsentText(ConsentRequest{
		Manifest: Manifest{Name: "Demo", Version: "1.0", Main: "main.mjs", Capabilities: []string{"git:read"}},
		Source:   Source{Kind: "url", Location: "https://example.com/x.zip"},
		Origin:   OriginLink,
	})
	for _, want := range []string{"A link asks", "https://example.com/x.zip", CapabilityLabels["git:read"], backgroundLine} {
		if !strings.Contains(c.Message, want) {
			t.Fatalf("consent missing %q:\n%s", want, c.Message)
		}
	}
	if c.Accept != "Install" || strings.Contains(c.Title+c.Message, "\u2014") {
		t.Fatalf("consent %+v", c)
	}
}

func TestPendingGrants(t *testing.T) {
	got := PendingGrants([]string{"a", "b", "c"}, []string{"b"})
	if len(got) != 2 || got[0] != "a" || got[1] != "c" {
		t.Fatalf("pending %v", got)
	}
}
