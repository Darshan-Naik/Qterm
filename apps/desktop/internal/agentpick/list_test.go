package agentpick

import (
	"strings"
	"testing"

	"qterm/internal/chat"
)

func TestAListedAgentTakesOver(t *testing.T) {
	agents := []Agent{{ID: "one", Name: "Agent One", Installed: true}, {ID: "two", Name: "Two", Installed: true}, {ID: "three", Name: "Three"}}
	list := Usable(Clean([]Pick{{AdapterID: " one ", Model: "big"}, {AdapterID: "gone"}, {AdapterID: "two"}, {AdapterID: "one"}, {AdapterID: "three"}}), agents)
	if len(list) != 3 || list[0] != (Pick{AdapterID: "one", Model: "big"}) {
		t.Fatalf("list %+v", list)
	}
	h := NewHealth()
	if got, err := FromList(list, "", agents, h); err != nil || got.AdapterID != "one" {
		t.Fatalf("first %+v %v", got, err)
	}
	if got, err := FromList(list, "Two", agents, h); err != nil || got.AdapterID != "two" {
		t.Fatalf("the one asked for %+v %v", got, err)
	}
	if _, err := FromList(list, "nine", agents, h); err == nil || !strings.Contains(err.Error(), "one (big), or two, or three") {
		t.Fatalf("only among those: %v", err)
	}

	h.Failed("one", chat.Failure{Kind: chat.FailureLimit})
	if got, ok := Next(list, "one", agents, h); !ok || got.AdapterID != "two" {
		t.Fatalf("next %+v %v", got, ok)
	}
	if _, err := FromList(list, "one", agents, h); err == nil || !strings.Contains(err.Error(), "usage limit") {
		t.Fatalf("it would only fail again: %v", err)
	}
	h.Failed("two", chat.Failure{Kind: chat.FailureSignIn})
	if got, ok := Next(list, "two", agents, h); ok {
		t.Fatalf("nobody is left, got %+v", got)
	}
}
