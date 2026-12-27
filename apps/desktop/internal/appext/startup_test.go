package appext

import (
	"os"
	"testing"
	"time"
)

func TestStartupCheck(t *testing.T) {
	dir := t.TempDir()
	fresh := func() *startupCheck { s := newStartupCheck(dir); s.stable = 30 * time.Millisecond; return s }
	marked := func() bool { _, err := os.Stat(fresh().path); return err == nil }

	s := fresh()
	if s.begin(true) || !marked() {
		t.Fatal("a first launch should be marked and not count as failed")
	}
	// It died: nothing cleared the mark.
	s = fresh()
	if !s.begin(true) {
		t.Fatal("a launch that died went unnoticed")
	}
	s.ready()
	time.Sleep(100 * time.Millisecond)
	if marked() {
		t.Fatal("a window that stayed up is still marked")
	}
	// Quit early by the user: not a failure.
	s = fresh()
	s.stable = time.Minute
	s.begin(true)
	s.end()
	if marked() {
		t.Fatal("an early quit counts as a failed start")
	}
	// Quit after waiting for a window that never drew.
	s = fresh()
	s.begin(true)
	time.Sleep(50 * time.Millisecond)
	s.end()
	if !marked() {
		t.Fatal("a window that never drew was forgotten")
	}
	if fresh().begin(false) || marked() {
		t.Fatal("a launch with no extensions on should clear the mark")
	}
}

func TestFailedStartHoldsExtensionsOff(t *testing.T) {
	data := t.TempDir()
	dir := writeExt(t, t.TempDir(), "look", `{"manifestVersion":1,"id":"look","name":"Look","version":"1"}`)
	persist := &memPersist{records: map[string]Record{
		"look": {ID: "look", Enabled: true, Source: Source{Kind: "link", Location: dir}},
	}}
	start := func() *Manager {
		m, err := NewManager(data, persist, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := m.Start(); err != nil {
			t.Fatal(err)
		}
		return m
	}
	first := start()
	if first.Paused() || first.registry.Active("look") == nil {
		t.Fatal("held off on a first launch")
	}
	first.server.Stop() // died: no Stop

	m := start()
	defer m.Stop()
	if !m.Paused() || m.registry.Active("look") != nil {
		t.Fatal("not held off after a launch that died")
	}
	info := m.registry.InfoOf("look")
	if !info.Enabled || !info.Paused {
		t.Fatalf("its own switch moved: %+v", info)
	}
	if !m.WindowReady() || m.WindowReady() {
		t.Fatal("the user should be told once")
	}
	told := 0
	m.OnPaused = func() { told++ }
	m.SetPaused(false)
	m.SetPaused(false)
	if m.Paused() || persist.paused || m.registry.Active("look") == nil || told != 1 {
		t.Fatalf("not let go: paused %v told %d", m.Paused(), told)
	}
}
