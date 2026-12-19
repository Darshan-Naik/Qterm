package appext

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// startScript runs an extension whose main.mjs is script, once it is ready.
func startScript(t *testing.T, manifest, script string) *Manager {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node is not installed")
	}
	dir := writeExt(t, t.TempDir(), "script", manifest)
	if err := os.WriteFile(filepath.Join(dir, "main.mjs"), []byte(script), 0o644); err != nil {
		t.Fatal(err)
	}
	persist := &memPersist{records: map[string]Record{
		"script": {ID: "script", Enabled: true, Source: Source{Kind: "link", Location: dir}, Granted: []string{"files:read"}, BackgroundGranted: true},
	}}
	m, err := NewManager(t.TempDir(), persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked("script")
	m.workers.Start("script")
	t.Cleanup(m.workers.StopAll)
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if info := m.registry.InfoOf("script"); info != nil && info.Background == "running" {
			return m
		}
	}
	t.Fatalf("script never started: %+v", m.Logs("script"))
	return nil
}

func TestCommandRepliesAreNeverTakenForTimeouts(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"S","version":"1","main":"main.mjs","contributes":{"commands":[{"id":"ping","title":"Ping"}]}}`,
		`export default (q) => q.commands.register('ping', () => 'pong');`)
	for i := 0; i < 50; i++ {
		got, err := m.RunCommand("script", "ping", nil)
		if err != nil || got != "pong" {
			t.Fatalf("call %d: %v %v", i, got, err)
		}
	}
}
