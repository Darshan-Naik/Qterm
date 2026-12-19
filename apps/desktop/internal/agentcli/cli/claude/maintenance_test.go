package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestClaudeNativeAndLatest(t *testing.T) {
	if !isClaudeNative("/Users/u/.local/bin/claude", "/Users/u/.local/share/claude/versions/2.1.3") {
		t.Fatal("installer path not native")
	}
	if isClaudeNative("/opt/homebrew/bin/claude", "/opt/homebrew/Caskroom/claude-code/2.1.3/claude") {
		t.Fatal("cask counted as native")
	}
	if v := parseClaudeLatest([]byte("2.1.30\n")); v != "2.1.30" {
		t.Fatalf("latest %q", v)
	}
	if v := parseClaudeLatest([]byte("<html>")); v != "" {
		t.Fatalf("html read as %q", v)
	}
}

func TestClaudeChannelRoundTrip(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	if got := readClaudeChannel(); got != core.ChannelLatest {
		t.Fatalf("default %q", got)
	}
	path := filepath.Join(home, ".claude", "settings.json")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(`{"model":"x"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := writeClaudeChannel(core.ChannelStable); err != nil {
		t.Fatal(err)
	}
	if got := readClaudeChannel(); got != core.ChannelStable {
		t.Fatalf("after write %q", got)
	}
	b, _ := os.ReadFile(path)
	if !strings.Contains(string(b), `"model": "x"`) {
		t.Fatalf("lost other keys: %s", b)
	}
	if err := os.WriteFile(path, []byte(`{broken`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := writeClaudeChannel(core.ChannelLatest); err == nil {
		t.Fatal("overwrote a file it couldn't read")
	}
}
