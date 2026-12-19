package claude

import (
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestChatArgsReadOnlyDropsEditTools(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{ReadOnly: true}, false, false), " ")
	if !strings.Contains(args, "--disallowedTools=Edit,Write,NotebookEdit") {
		t.Fatalf("missing disallowed tools: %s", args)
	}
	if strings.Contains(strings.Join(chatArgs(core.ChatStartOptions{}, false, false), " "), "disallowedTools") {
		t.Fatal("a writing chat should keep its edit tools")
	}
}
