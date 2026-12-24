package main

import (
	"testing"

	"qterm/internal/agentcli"
	"qterm/internal/chat"
)

func TestMergeCommands(t *testing.T) {
	got := mergeCommands(
		[]chat.CommandInfo{{Name: "/review", ArgumentHint: "[pr]"}, {Name: "compact"}},
		[]agentcli.ChatCommand{{Name: "review"}, {Name: "ship", Description: "Ships"}},
	)
	want := []string{"/review", "compact", "ship"}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i, name := range want {
		if got[i].Name != name {
			t.Fatalf("got %+v, want %v", got, want)
		}
	}
	if got[0].ArgumentHint != "[pr]" {
		t.Fatal("the agent's own entry lost its argument hint")
	}
	if none := mergeCommands(nil, nil); none == nil || len(none) != 0 {
		t.Fatalf("got %v, want an empty list", none)
	}
}
