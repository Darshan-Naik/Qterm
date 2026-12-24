package agentcli

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

// onlyOnPath leaves the named commands as the only ones the app can find.
func onlyOnPath(t *testing.T, names ...string) {
	t.Helper()
	core.EnsureUserPath()
	dir := t.TempDir()
	for _, name := range names {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", dir)
	t.Setenv("HOME", t.TempDir())
}

func TestCLIInstalls(t *testing.T) {
	onlyOnPath(t, "kimi")
	list := CLIInstalls(true)
	if len(list) != len(AgentAdapters()) {
		t.Fatalf("%d rows for %d agents", len(list), len(AgentAdapters()))
	}
	for _, it := range list {
		if it.AdapterID == "plain" {
			t.Fatal("plain shell must never be offered as an agent install")
		}
		if want := it.AdapterID == "kimi"; it.Installed != want {
			t.Errorf("%s installed = %v", it.AdapterID, it.Installed)
		}
		if it.Installed != (it.AuthStatus != "") {
			t.Errorf("%s: sign-in state %q", it.AdapterID, it.AuthStatus)
		}
	}
	// Cached answer matches.
	if again := CLIInstalls(false); len(again) != len(list) {
		t.Fatalf("cache changed length: %d vs %d", len(again), len(list))
	}
}

func TestRegistryKeepsKnownIDs(t *testing.T) {
	// Saved sessions, bots and automations name these.
	for _, id := range []string{"claude", "codex", "gemini", "grok", "agy", "cursor", "plain"} {
		if _, ok := Find(id); !ok {
			t.Errorf("%s is gone", id)
		}
	}
	if len(All()) < 40 {
		t.Fatalf("only %d adapters", len(All()))
	}
}

func TestMCPNeedsAManager(t *testing.T) {
	onlyOnPath(t)
	server := core.MCPServer{Command: "x"}
	if SaveMCP("aider", core.MCPEdit{Name: "a", Server: server}) == nil || RemoveMCP("nope", "a", "", "") == nil {
		t.Fatal("expected errors")
	}
	if err := SaveMCP("codex", core.MCPEdit{Name: "a", Server: server}); err != nil {
		t.Fatal(err)
	}
	caps, err := GetToolsCaps("codex")
	if err != nil || len(caps.MCPScopes) != 2 {
		t.Fatalf("%+v %v", caps, err)
	}
}

// Released ids name saved sessions, defaults and switched-off providers.
func TestAdapterIDs(t *testing.T) {
	kept := map[string]bool{"claude": false, "codex": false, "gemini": false, "grok": false, "agy": false, "cursor": false, "plain": false}
	for _, id := range strings.Fields(`opencode copilot pi kiro kimi droid goose cline qwen-code muse opencode2 fx devin
		kilo aug hermes codebuddy omp mimo-code dsh qoder-cn aider amp crush continue mistral-vibe rovo qoder
		minimax-code openclaude autohand codebuff command-code trae zcode openclaw`) {
		kept[id] = true
	}
	seen := map[string]bool{}
	for _, a := range All() {
		optIn, known := kept[a.ID()]
		if !known || seen[a.ID()] || IsOptIn(a.ID()) != optIn {
			t.Errorf("%s: known %v, repeated %v, opt-in %v", a.ID(), known, seen[a.ID()], IsOptIn(a.ID()))
		}
		seen[a.ID()] = true
	}
	if len(seen) != len(kept) {
		t.Errorf("%d agents of %d", len(seen), len(kept))
	}
}
