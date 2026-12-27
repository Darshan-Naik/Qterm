package claude

import (
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestChatArgsOpenExtraFolders(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{ReadDirs: []string{"/guides", "/w/other docs"}}, false, false), "|")
	if !strings.Contains(args, "|--add-dir=/guides|--add-dir=/w/other docs") {
		t.Fatalf("args: %s", args)
	}
}

func TestChatArgsReadOnlyDropsEditTools(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{ReadOnly: true}, false, false), " ")
	if !strings.Contains(args, "--disallowedTools=Edit,Write,NotebookEdit") {
		t.Fatalf("missing disallowed tools: %s", args)
	}
	if strings.Contains(strings.Join(chatArgs(core.ChatStartOptions{}, false, false), " "), "disallowedTools") {
		t.Fatal("a writing chat should keep its edit tools")
	}
}
