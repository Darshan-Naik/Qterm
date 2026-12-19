package codex

import (
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

func TestReadOnlyChatUsesReadOnlySandbox(t *testing.T) {
	p := threadParams(core.ChatStartOptions{PermissionMode: chat.ModeAuto, ReadOnly: true})
	if p["sandbox"] != "read-only" {
		t.Fatalf("sandbox = %v", p["sandbox"])
	}
	if threadParams(core.ChatStartOptions{PermissionMode: chat.ModeAuto})["sandbox"] != "workspace-write" {
		t.Fatal("auto without read-only should write")
	}
	if policyForOpts(chat.ModeAuto, true).sandboxPolicy["type"] != "readOnly" {
		t.Fatal("turn policy should be read-only")
	}
}
