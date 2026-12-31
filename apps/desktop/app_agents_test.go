package main

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/config"
)

// agentsOnPath leaves the named commands as the only agents on the machine.
func agentsOnPath(t *testing.T, names ...string) *App {
	t.Helper()
	core.EnsureUserPath()
	home, bin := t.TempDir(), t.TempDir()
	for _, name := range names {
		if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("HOME", home)
	t.Setenv("PATH", bin)
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	return &App{store: store}
}

func TestDefaultAgents(t *testing.T) {
	a := agentsOnPath(t, "pi", "kimi", "aider")
	setDefault := func(id string) {
		if err := a.store.Update(func(cfg *config.AppConfig) { cfg.DefaultAdapterID = id }); err != nil {
			t.Fatal(err)
		}
	}
	cases := []struct{ chosen, agent, crew string }{
		{"", "pi", "kimi"},
		{"pi", "pi", "kimi"},
		{"kimi", "kimi", "kimi"},
		{"gone", "pi", "kimi"},
	}
	for _, c := range cases {
		setDefault(c.chosen)
		if got, crew := a.defaultAdapterID(), a.crewAdapterID(); got != c.agent || crew != c.crew {
			t.Errorf("chosen %q: agent %q, crew %q", c.chosen, got, crew)
		}
	}
}

func TestCrewNeedsTheAppsTools(t *testing.T) {
	for id, ok := range map[string]bool{"claude": true, "kimi": true, "pi": false, "aider": false, "unknown": true} {
		if err := checkCrewAdapter(id); (err == nil) != ok {
			t.Errorf("%s: %v", id, err)
		}
	}
}

func TestUsageAndMemoryFollowTheAgentsInUse(t *testing.T) {
	a := agentsOnPath(t, "kimi", "aider", "opencode")
	ids := func() (out []string) {
		for _, r := range a.usageAgents() {
			out = append(out, r.ID)
		}
		return out
	}
	if got := ids(); len(got) != 2 {
		t.Fatalf("usage of %v", got)
	}
	if _, err := a.SetProviderEnabled("kimi", false); err != nil {
		t.Fatal(err)
	}
	if got := ids(); len(got) != 1 || got[0] != "opencode" {
		t.Fatalf("usage of %v", got)
	}
	if files := a.MemoryOverview(); len(files) != 1 || files[0].AdapterID != "opencode" {
		t.Fatalf("%+v", files)
	}
	ad, _ := agentcli.Find("qwen-code")
	if res := a.MemoryWrite(ad.ID(), "notes", ""); !res.OK {
		t.Fatal(res.Error)
	}
	if files := a.MemoryOverview(); len(files) != 2 {
		t.Fatalf("%+v", files)
	}
}
