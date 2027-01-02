package agentcli

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/jsonc"
)

const testMCPCommand = "/x/Qterm.app/Contents/MacOS/q-term"

// What an earlier version left, for every session on the computer to load.
var installedEverywhere = map[string]string{
	".grok/hooks/qterm.json":                                `{"description":"qterm-agent-bridge","hooks":{}}`,
	".grok/plugins/qterm/.mcp.json":                         `{"mcpServers":{"qterm":{"command":"` + testMCPCommand + `"}}}`,
	".cursor/mcp.json":                                      `{"mcpServers":{"qterm":{"command":"` + testMCPCommand + `"},"mine":{"command":"x"}}}`,
	".cursor/permissions.json":                              `{"mcpAllowlist":["qterm:*","mine:*"]}`,
	".cursor/hooks.json":                                    `{"version":1,"hooks":{"stop":[{"command":"/bin/bash \"/h/.cursor/plugins/local/qterm/scripts/relay.sh\" cursor"},{"command":"mine"}]}}`,
	".cursor/plugins/local/qterm/mcp.json":                  `{"mcpServers":{"qterm":{"command":"` + testMCPCommand + `"}}}`,
	".gemini/antigravity-cli/plugins/qterm/mcp_config.json": `{"mcpServers":{"qterm":{"command":"` + testMCPCommand + `"}}}`,
	".gemini/config/plugins/qterm/mcp_config.json":          `{"mcpServers":{"qterm":{"command":"` + testMCPCommand + `"}}}`,
	".gemini/extensions/qterm/gemini-extension.json":        `{"name":"qterm","mcpServers":{"qterm":{"command":"` + testMCPCommand + `"}}}`,
	".gemini/extensions/qterm/GEMINI.md":                    "Use the Qterm MCP",
	".claude/settings.json":                                 `{"enabledPlugins":{"qterm@local":true,"mine@local":true},"permissions":{"allow":["Read","mcp__qterm"]}}`,
	".claude/plugins/installed_plugins.json":                `{"version":2,"plugins":{"qterm@local":[{"scope":"user"}],"mine@local":[{"scope":"user"}]}}`,
}

// TestConnectingGivesNoOtherSessionTheTools: what is in an agent's own folder
// every session on the computer reads, and may start. Qterm's server is never
// there, but for Codex's plugin, which is switched off.
func TestConnectingGivesNoOtherSessionTheTools(t *testing.T) {
	ids := []string{"claude", "codex", "grok", "agy", "gemini", "cursor"}
	for _, before := range []string{"nothing", "an earlier version's"} {
		t.Run(before, func(t *testing.T) {
			fakeCLI(t, "claude", "codex", "grok", "agy", "gemini", "cursor-agent")
			home, data := os.Getenv("HOME"), t.TempDir()
			if before != "nothing" {
				for rel, body := range installedEverywhere {
					path := filepath.Join(home, rel)
					if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
						t.Fatal(err)
					}
					if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
						t.Fatal(err)
					}
				}
			}
			for range 2 {
				for _, id := range ids {
					if _, err := Install(id, data, testMCPCommand); err != nil {
						t.Fatal(id, err)
					}
					a, _ := Find(id)
					if !a.Installed() {
						t.Errorf("%s isn't connected", id)
					}
					if PluginSnapshotsStale(id) {
						t.Errorf("%s would be connected again at every launch", id)
					}
				}
				ours := filepath.Dir(core.SessionPluginRoot("x"))
				_ = filepath.WalkDir(home, func(path string, d fs.DirEntry, err error) error {
					if path == ours || path == filepath.Join(home, ".codex") {
						return filepath.SkipDir
					}
					if err != nil || d.IsDir() {
						return err
					}
					if b, _ := os.ReadFile(path); strings.Contains(string(b), testMCPCommand) {
						t.Errorf("%s has Qterm's server: %s", path, b)
					}
					return nil
				})
			}
			codex, _ := os.ReadFile(filepath.Join(home, ".codex", "config.toml"))
			if !strings.Contains(string(codex), "[plugins.\"qterm@home\"]\nenabled = false") {
				t.Errorf("Codex's plugin is on:\n%s", codex)
			}
			for id, brings := range map[string]bool{"claude": true, "codex": true, "grok": true, "agy": false, "gemini": false, "cursor": false} {
				a, _ := Find(id)
				if args := core.SessionPluginArgs(a); (args != "") != brings {
					t.Errorf("%s's sessions get %q", id, args)
				}
			}
			if before != "nothing" {
				for rel, want := range map[string]string{".cursor/mcp.json": "mine", ".cursor/permissions.json": "mine:*", ".cursor/hooks.json": `"mine"`, ".claude/settings.json": "mine@local"} {
					if b, _ := os.ReadFile(filepath.Join(home, rel)); !strings.Contains(string(b), want) {
						t.Errorf("the user's own is gone from %s: %s", rel, b)
					}
				}
				if b, _ := os.ReadFile(filepath.Join(home, ".claude/settings.json")); strings.Contains(string(b), "qterm") {
					t.Errorf("Claude still has it everywhere: %s", b)
				}
				if b, _ := os.ReadFile(filepath.Join(home, ".cursor/hooks.json")); strings.Contains(string(b), "plugins/local") {
					t.Errorf("the earlier hooks are left: %s", b)
				}
				if _, err := os.Stat(filepath.Join(home, ".grok/hooks/qterm.json")); err == nil {
					t.Error("Grok would say everything twice")
				}
			}
			for _, id := range ids {
				a, _ := Find(id)
				if err := Uninstall(id, data); err != nil || a.Installed() {
					t.Errorf("%s is still connected (%v)", id, err)
				}
			}
			for _, rel := range []string{".cursor/hooks.json", ".gemini/config/hooks.json"} {
				if b, _ := os.ReadFile(filepath.Join(home, rel)); strings.Contains(string(b), "relay") || strings.Contains(string(b), "hook.sh") {
					t.Errorf("left in %s: %s", rel, b)
				}
			}
		})
	}
}

// TestHooksAnswerOnceQtermIsGone: an agent waits on its hooks, in every session.
func TestHooksAnswerOnceQtermIsGone(t *testing.T) {
	fakeCLI(t, "cursor-agent")
	if _, err := Install("cursor", t.TempDir(), testMCPCommand); err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Hooks map[string][]struct{ Command string }
	}
	if err := jsonc.ReadFile(filepath.Join(os.Getenv("HOME"), ".cursor", "hooks.json"), &doc); err != nil {
		t.Fatal(err)
	}
	command := doc.Hooks["stop"][0].Command
	t.Setenv("QTERM_SESSION_ID", "")
	for _, gone := range []bool{false, true} {
		if gone {
			_ = os.RemoveAll(core.SessionPluginRoot("cursor"))
		}
		if got := runTyped(t, "echo '{}' | "+command); strings.TrimSpace(got) != "{}" {
			t.Errorf("gone %v: %q", gone, got)
		}
	}
}
