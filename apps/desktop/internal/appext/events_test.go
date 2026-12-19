package appext

import (
	"os"
	"path/filepath"
	"testing"
)

func writeExt(t *testing.T, root, id, manifest string) string {
	t.Helper()
	dir := filepath.Join(root, id)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ManifestFileName), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestEmitEventReachesOnlyGrantedPages(t *testing.T) {
	data := t.TempDir()
	src := t.TempDir()
	a := writeExt(t, src, "with-grant", `{"manifestVersion":1,"id":"with-grant","name":"A","version":"1","capabilities":["workspace:read"]}`)
	b := writeExt(t, src, "no-grant", `{"manifestVersion":1,"id":"no-grant","name":"B","version":"1","capabilities":[]}`)
	persist := &memPersist{records: map[string]Record{
		"with-grant": {ID: "with-grant", Enabled: true, Source: Source{Kind: "link", Location: a}, Granted: []string{"workspace:read"}},
		"no-grant":   {ID: "no-grant", Enabled: true, Source: Source{Kind: "link", Location: b}},
	}}
	m, err := NewManager(data, persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"with-grant", "no-grant"} {
		m.loadLocked(id)
	}
	var got [][]string
	m.OnPageEvent = func(ids []string, name string, _ any) {
		got = append(got, append([]string{name}, ids...))
	}
	m.EmitEvent("session.created", map[string]any{}, "workspace:read")
	m.EmitEvent("hello", nil, "")
	m.postToPages("no-grant", "from-script", nil)
	if len(got) != 3 {
		t.Fatalf("got %v", got)
	}
	if len(got[0]) != 2 || got[0][1] != "with-grant" {
		t.Fatalf("granted event went to %v", got[0])
	}
	if len(got[1]) != 3 {
		t.Fatalf("ungated event went to %v", got[1])
	}
	if got[2][1] != "no-grant" {
		t.Fatalf("post went to %v", got[2])
	}
	if m.HasListeners("chat:read") {
		t.Fatal("nobody holds chat:read")
	}
}
