package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
)

func TestTheUsersNameForASessionReachesItsAgent(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("CLAUDE_CONFIG_DIR", "")
	const conv = "11111111-2222-3333-4444-555555555555"
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Name: "claude 1", Cwd: "/w", AgentCLI: "claude", AgentSessionID: conv}}
	})
	path := filepath.Join(home, ".claude", "projects", "-w", conv+".jsonl")
	names := func() int {
		b, _ := os.ReadFile(path)
		return strings.Count(string(b), `"customTitle":"Login fix"`)
	}
	wait := func(want int, why string) {
		t.Helper()
		for deadline := time.Now().Add(3 * time.Second); names() != want; time.Sleep(5 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("%s: named %d times, want %d", why, names(), want)
			}
		}
	}
	shared := func() bool { _, ok := a.namesShared.Load("s"); return ok }

	// Named before the agent has written anything down.
	if !a.RenameSession("s", "Login fix") {
		t.Fatal("not renamed")
	}
	for deadline := time.Now().Add(3 * time.Second); shared(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("it counts as given, with nowhere to have put it")
		}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	a.chat.SetWorking("s", true)
	a.chat.SetWorking("s", false)
	wait(1, "the turn's end tries again")
	a.shareSessionName("s")
	time.Sleep(50 * time.Millisecond)
	wait(1, "given once")

	// A name the app came up with is not the user's.
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions[0].NameLocked, cfg.Sessions[0].Name = false, "First prompt" })
	a.shareSessionName("s")
	time.Sleep(50 * time.Millisecond)
	if b, _ := os.ReadFile(path); strings.Contains(string(b), "First prompt") {
		t.Fatal("shared a name nobody chose")
	}
}
