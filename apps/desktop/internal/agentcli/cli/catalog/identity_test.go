package catalog

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

func TestAnotherToolOfTheSameNameIsNotTheAgent(t *testing.T) {
	bin, home := t.TempDir(), t.TempDir()
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	t.Setenv("HOME", home)
	asked := filepath.Join(home, "asked")
	age := time.Now().Add(-time.Hour)
	install := func(path, says string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("#!/bin/sh\necho x >> "+asked+"\necho '"+says+"'\n"), 0o755); err != nil {
			t.Fatal(err)
		}
		age = age.Add(time.Minute)
		if err := os.Chtimes(path, age, age); err != nil {
			t.Fatal(err)
		}
	}
	cases := []struct {
		id, says string
		want     bool
	}{
		{"goose", "goose version: v3.24.1", false},
		{"goose", " 1.9.0", true},
		{"fx", "39.0.4", false},
		{"fx", "fx 0.0.18", true},
	}
	for _, c := range cases {
		install(filepath.Join(bin, c.id), c.says)
		a := find(t, c.id)
		if _, ok := a.Available(); ok != c.want {
			t.Errorf("%s saying %q: %v", c.id, c.says, ok)
		}
		if m, _ := core.MaintenanceFor(a); m.Command != "" || (m.FallbackPath() != "") != c.want {
			t.Errorf("%s saying %q would be updated: %+v", c.id, c.says, m)
		}
	}
	// The other tool first on PATH doesn't hide the agent where its installer
	// put it, for a terminal or a chat.
	install(filepath.Join(bin, "fx"), "39.0.4")
	own := filepath.Join(home, ".local/bin/fx")
	install(own, "fx 0.0.18")
	_ = os.Remove(asked)
	for range 3 {
		if path, ok := find(t, "fx").Available(); !ok || path != own {
			t.Fatalf("found %q", path)
		}
	}
	if b, _ := os.ReadFile(asked); len(b) != len("x\nx\n") {
		t.Fatalf("each binary is asked once, got %q", b)
	}
}
