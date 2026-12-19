package agentupdate

import (
	"sync/atomic"
	"testing"

	"qterm/internal/agentcli/core"
)

type fakePluginAdapter struct {
	core.Adapter
	id        string
	checks    int32
	refreshes int32
	infos     []core.PluginUpdate
}

func (f *fakePluginAdapter) ID() string   { return f.id }
func (f *fakePluginAdapter) Name() string { return "Fake" }
func (f *fakePluginAdapter) CheckPluginUpdates() ([]core.PluginUpdate, error) {
	atomic.AddInt32(&f.checks, 1)
	return f.infos, nil
}
func (f *fakePluginAdapter) RefreshMarketplaces() error {
	atomic.AddInt32(&f.refreshes, 1)
	return nil
}

func TestPluginsCheckCachesAndBusts(t *testing.T) {
	a := &fakePluginAdapter{id: "x", infos: []core.PluginUpdate{{Ref: "p@m", LatestVersion: "2.0.0", UpdateAvailable: true}}}
	p := NewPlugins(PluginHost{Adapters: func() []core.Adapter { return []core.Adapter{a} }})
	if _, err := p.Check("x", false); err != nil {
		t.Fatal(err)
	}
	p.Check("x", false)
	if a.checks != 1 {
		t.Fatalf("checked %d times, want cached", a.checks)
	}
	p.Check("x", true)
	p.Bust("x")
	p.Check("x", false)
	if a.checks != 3 {
		t.Fatalf("checked %d times after fresh and bust", a.checks)
	}
	if _, err := p.Check("missing", false); err == nil {
		t.Fatal("unsupported adapter checked")
	}
}

func TestPluginsPass(t *testing.T) {
	a := &fakePluginAdapter{id: "x", infos: []core.PluginUpdate{
		{Ref: "new@m", LatestVersion: "2.0.0", UpdateAvailable: true},
		{Ref: "same@m", LatestVersion: "1.0.0"},
		{Ref: "unnamed@m", UpdateAvailable: true},
	}}
	off := &fakePluginAdapter{id: "off"}
	var updated []string
	var emitted []PluginsAutoUpdated
	refresh, update := true, true
	p := NewPlugins(PluginHost{
		Adapters:     func() []core.Adapter { return []core.Adapter{a, off} },
		Usable:       func(id string) bool { return id == "x" },
		Settings:     func() (bool, bool) { return refresh, update },
		UpdatePlugin: func(_, ref string) error { updated = append(updated, ref); return nil },
		Emit:         func(r []PluginsAutoUpdated) { emitted = r },
	})
	p.Pass()
	if a.refreshes != 1 || off.refreshes != 0 {
		t.Fatalf("refreshes %d / %d", a.refreshes, off.refreshes)
	}
	if len(updated) != 1 || updated[0] != "new@m" {
		t.Fatalf("updated %v", updated)
	}
	if len(emitted) != 1 || emitted[0].Plugins[0] != "new@m" {
		t.Fatalf("emitted %+v", emitted)
	}

	refresh, update = false, false
	updated = nil
	p.Pass()
	if a.refreshes != 1 || len(updated) != 0 {
		t.Fatal("ran with both switches off")
	}
}
