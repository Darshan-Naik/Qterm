package codex

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

// fakeCodex switches the plugin on when it is added, as the real one does.
const fakeCodex = `#!/bin/sh
[ "$2" = add ] || exit 0
sed -i.bak 's/^enabled = false/enabled = true/' "$HOME/.codex/config.toml" 2>/dev/null
grep -q 'plugins."qterm@home"' "$HOME/.codex/config.toml" || printf '\n[plugins."qterm@home"]\nenabled = true\n' >> "$HOME/.codex/config.toml"
`

func TestOnlyASessionSwitchesThePluginOn(t *testing.T) {
	home, bin := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	if err := os.WriteFile(filepath.Join(bin, "codex"), []byte(fakeCodex), 0o755); err != nil {
		t.Fatal(err)
	}
	a := adapter{}
	if a.Installed() || a.SessionPluginArgs() != "" {
		t.Fatal("connected before it was")
	}
	for range 2 {
		if _, err := install(core.InstallCtx{DataDir: t.TempDir(), Token: "t", MCPCommand: "/x/q-term"}); err != nil {
			t.Fatal(err)
		}
		refreshed.Wait()
		b, _ := os.ReadFile(configToml())
		if !strings.Contains(string(b), "[plugins.\"qterm@home\"]\nenabled = false\n") {
			t.Fatalf("on for every session:\n%s", b)
		}
		if !a.Installed() {
			t.Fatal("switched off reads as not connected")
		}
	}
	if got, want := a.SessionPluginArgs(), `-c 'plugins={"qterm@home"={enabled=true}}'`; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
	if err := a.Uninstall(core.InstallCtx{}); err != nil {
		t.Fatal(err)
	}
	if a.Installed() || a.SessionPluginArgs() != "" {
		t.Fatal("disconnected, it still has the plugin")
	}
}
