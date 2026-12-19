package acp

import (
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

func TestReadOnlyChatRefusesEdits(t *testing.T) {
	c := &connection{opts: core.ChatStartOptions{ReadOnly: true}, permissionMode: chat.ModeFullAccess}
	for _, kind := range []string{"edit", "delete", "move"} {
		if got := c.autoDecision(jsonValue{"kind": kind}); got != "deny" {
			t.Fatalf("%s: got %q, want deny", kind, got)
		}
	}
	if got := c.autoDecision(jsonValue{"kind": "execute"}); got != "allow" {
		t.Fatalf("execute should still follow the mode, got %q", got)
	}
}
