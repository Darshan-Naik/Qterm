package gemini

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

func TestChatLaunchUsesDefaultApprovalModeAndNoBrowser(t *testing.T) {
	dir := t.TempDir()
	argsFile := filepath.Join(dir, "args")
	envFile := filepath.Join(dir, "env")
	script := `#!/bin/sh
printf '%s' "$*" > "$GEMINI_TEST_ARGS"
printf '%s' "$NO_BROWSER" > "$GEMINI_TEST_ENV"
exit 1
`
	if err := os.WriteFile(filepath.Join(dir, "gemini"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	t.Setenv("GEMINI_TEST_ARGS", argsFile)
	t.Setenv("GEMINI_TEST_ENV", envFile)

	_, _ = (adapter{}).Chat().StartChat(core.ChatStartOptions{Cwd: dir}, stubHost{})

	gotArgs, err := os.ReadFile(argsFile)
	if err != nil {
		t.Fatalf("read args: %v", err)
	}
	if got := strings.TrimSpace(string(gotArgs)); got != "--acp --approval-mode default" {
		t.Fatalf("args = %q, want %q", got, "--acp --approval-mode default")
	}
	gotEnv, err := os.ReadFile(envFile)
	if err != nil {
		t.Fatalf("read env: %v", err)
	}
	if got := strings.TrimSpace(string(gotEnv)); got != "true" {
		t.Fatalf("NO_BROWSER = %q, want %q", got, "true")
	}
}
