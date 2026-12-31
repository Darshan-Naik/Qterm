package cursor

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

type stubHost struct{}

func (stubHost) UpsertItem(chat.Item)                     {}
func (stubHost) SetWorking(bool)                          {}
func (stubHost) SetMeta(core.ChatMeta)                    {}
func (stubHost) SetResumeID(string)                       {}
func (stubHost) SetCommands([]core.ChatCommand)           {}
func (stubHost) SetContext(int, int)                      {}
func (stubHost) SetSuggestion(string)                     {}
func (stubHost) SetBackgroundTasks([]chat.BackgroundTask) {}
func (stubHost) Closed(string)                            {}
func (stubHost) RequestApproval(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
	return core.ChatApprovalResponse{Decision: "deny"}, nil
}

func TestAvailableResolvesFallbackPathAndAgentAlias(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", t.TempDir())

	localBin := filepath.Join(home, ".local", "bin")
	if err := os.MkdirAll(localBin, 0o755); err != nil {
		t.Fatal(err)
	}
	fallback := filepath.Join(localBin, "cursor-agent")
	if err := os.WriteFile(fallback, []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	got, ok := (adapter{}).Available()
	if !ok || got != fallback {
		t.Fatalf("Available() = (%q, %v), want (%q, true)", got, ok, fallback)
	}

	// Alias "agent" on PATH takes precedence over fallback.
	binDir := t.TempDir()
	alias := filepath.Join(binDir, "agent")
	if err := os.WriteFile(alias, []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", binDir)
	got, ok = (adapter{}).Available()
	if !ok || got != alias {
		t.Fatalf("Available() with agent alias = (%q, %v), want (%q, true)", got, ok, alias)
	}
}

func TestChatLaunchDisablesAutoUpdate(t *testing.T) {
	dir := t.TempDir()
	argsFile := filepath.Join(dir, "args")
	script := `#!/bin/sh
printf '%s' "$*" > "$CURSOR_TEST_ARGS"
exit 1
`
	if err := os.WriteFile(filepath.Join(dir, "agent"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	t.Setenv("CURSOR_TEST_ARGS", argsFile)

	_, _ = (adapter{}).Chat().StartChat(core.ChatStartOptions{Cwd: dir}, stubHost{})

	gotArgs, err := os.ReadFile(argsFile)
	if err != nil {
		t.Fatalf("read args: %v", err)
	}
	if got := strings.TrimSpace(string(gotArgs)); got != "--disable-auto-update acp" {
		t.Fatalf("args = %q, want %q", got, "--disable-auto-update acp")
	}
}
