package agentcli

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

// Agents whose plugin is a copy of their own. Claude's sessions load the app's.

func TestPluginSnapshotsStaleUntilCacheMatchesBuild(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)

	root := filepath.Join(home, ".codex", "plugins", "qterm")
	if err := os.MkdirAll(filepath.Join(root, ".codex-plugin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, ".codex-plugin", "plugin.json"), []byte(`{"name":"qterm","version":"`+core.PluginVersion()+`"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := core.WriteQtermSkill(filepath.Join(root, "skills", "qterm-terminal")); err != nil {
		t.Fatal(err)
	}

	cache := filepath.Join(home, ".codex", "plugins", "cache", "local", "qterm", "1.0.0")
	if err := os.MkdirAll(filepath.Join(cache, ".codex-plugin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cache, ".codex-plugin", "plugin.json"), []byte(`{"name":"qterm","version":"1.0.0"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(cache, "skills", "qterm-terminal"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cache, "skills", "qterm-terminal", "SKILL.md"), []byte("---\nname: qterm-terminal\ndescription: old\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	if !PluginSnapshotsStale("codex") {
		t.Fatal("cached plugin should be stale")
	}
	if err := core.PublishQtermPlugin(root, []string{filepath.Join(home, ".codex", "plugins")}); err != nil {
		t.Fatal(err)
	}
	if PluginSnapshotsStale("codex") {
		t.Fatal("cache should match this build after publish")
	}
	if PluginSnapshotsStale("missing") {
		t.Fatal("unknown CLI is not stale")
	}
}
