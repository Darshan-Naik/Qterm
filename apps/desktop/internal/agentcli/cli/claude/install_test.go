package claude

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

// connect installs the plugin in a home of its own, with a `claude` on PATH
// that does nothing.
func connect(t *testing.T) (home string) {
	t.Helper()
	home = t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", "")
	bin := t.TempDir()
	if err := os.WriteFile(filepath.Join(bin, "claude"), []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	setCLIVersion(t, claudeWanted)
	if _, err := (adapter{}).Install(core.InstallCtx{DataDir: t.TempDir(), Token: "t", MCPCommand: "/x/q-term"}); err != nil {
		t.Fatal(err)
	}
	return home
}

func TestConnectingTouchesNothingOfClaudes(t *testing.T) {
	home := connect(t)
	if !(adapter{}).Installed() {
		t.Fatal("not connected")
	}
	for _, rel := range []string{".claude", ".claude.json"} {
		if _, err := os.Stat(filepath.Join(home, rel)); err == nil {
			t.Errorf("%s was written: every session on the computer reads it", rel)
		}
	}
	for _, rel := range []string{".claude-plugin/plugin.json", ".mcp.json", "hooks/hooks.json", "hooks/relay.sh", "skills/qterm-terminal/SKILL.md"} {
		if _, err := os.Stat(filepath.Join(pluginRoot(), rel)); err != nil {
			t.Errorf("the plugin lacks %s", rel)
		}
	}
}

func TestOnlyASessionGetsThePlugin(t *testing.T) {
	connect(t)
	a := adapter{}
	args := a.SessionPluginArgs()
	if !strings.Contains(args, "--plugin-dir="+core.ShellQuote(pluginRoot())) || !strings.Contains(args, "mcp__plugin_qterm_qterm") {
		t.Fatalf("args = %s", args)
	}
	if err := a.Uninstall(core.InstallCtx{}); err != nil {
		t.Fatal(err)
	}
	if a.Installed() || a.SessionPluginArgs() != "" {
		t.Fatal("disconnected, it still has the plugin")
	}
}

func TestDisconnectingRemovesAnEarlierVersionsPlugin(t *testing.T) {
	home := connect(t)
	for path, body := range map[string]string{
		".claude/plugins/qterm/.claude-plugin/plugin.json":                   `{"name":"qterm","version":"1.4.7"}`,
		".claude/plugins/cache/local/qterm/1.4.7/.claude-plugin/plugin.json": `{"name":"qterm","version":"1.4.7"}`,
		".claude/plugins/cache/local/mine/1.0.0/.claude-plugin/plugin.json":  `{"name":"mine"}`,
		".claude/plugins/installed_plugins.json":                             `{"version":2,"plugins":{"qterm@local":[{"scope":"user"}],"mine@local":[{"scope":"user"}]}}`,
		".claude/plugins/.claude-plugin/marketplace.json":                    `{"name":"local","plugins":[{"name":"qterm"},{"name":"mine"}]}`,
		".claude/settings.json":                                              `{"enabledPlugins":{"qterm@local":true,"mine@local":true},"permissions":{"allow":["Read","mcp__qterm"]}}`,
	} {
		path = filepath.Join(home, path)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if !installedEverywhere() {
		t.Fatal("the earlier one isn't seen")
	}
	if err := (adapter{}).Uninstall(core.InstallCtx{}); err != nil {
		t.Fatal(err)
	}
	mine := 0
	_ = filepath.WalkDir(filepath.Join(home, ".claude"), func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, _ := os.ReadFile(path)
		if strings.Contains(path, "qterm") || strings.Contains(string(b), "qterm") {
			t.Errorf("left in %s: %s", path, b)
		}
		if strings.Contains(string(b), "mine") {
			mine++
		}
		return nil
	})
	if mine != 4 {
		t.Errorf("the user's own plugin is in %d of 4 files", mine)
	}
}
