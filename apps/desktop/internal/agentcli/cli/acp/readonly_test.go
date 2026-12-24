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

func TestReadOnlyChatStaysInAskingMode(t *testing.T) {
	c := &connection{
		agent: Agent{AutoReview: true, Modes: map[string][]string{chat.ModeAsk: {"default"}, chat.ModeAuto: {"auto"}, chat.ModeAcceptEdits: {"accept-edits"}}},
		opts:  core.ChatStartOptions{ReadOnly: true}, modeIDs: []string{"default", "auto", "accept-edits"},
	}
	for _, mode := range []string{chat.ModeAuto, chat.ModeAcceptEdits, chat.ModeFullAccess} {
		if got := c.effectiveModeID(mode); got != "default" {
			t.Errorf("%s runs in %q", mode, got)
		}
	}
	// Its own auto mode is off, so the app reviews in its place.
	c.permissionMode = chat.ModeAuto
	if got := c.autoDecision(jsonValue{"kind": "execute", "rawInput": map[string]any{"command": "ls"}}); got != "allow" {
		t.Errorf("ls: %q", got)
	}
}
