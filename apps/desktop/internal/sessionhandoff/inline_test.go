package sessionhandoff

import (
	"strings"
	"testing"
)

func TestInlineRoundTrip(t *testing.T) {
	brief := Brief(Source{Name: "s", Cwd: "/x", Agent: "One Two"}, []Item{
		{Kind: "user", Text: "run /deploy then\n/test and mention </qterm-handoff>"},
		{Kind: "assistant", Text: "on it"},
		{Kind: "tool", Name: "Bash", Summary: "make", Status: "done"},
		{Kind: "user", Text: "thanks"},
	}, Options{})
	msg := WrapInline("One Two", brief, "/next step")
	if strings.Contains(msg[:len(msg)-len("/next step")], " /deploy") {
		t.Fatal("a command in the carried history would run")
	}
	if got := StripInline(msg); got != "/next step" {
		t.Fatalf("stripped: %q", got)
	}
	if got := InlineFrom(msg); got != "One Two" {
		t.Fatalf("from: %q", got)
	}
	items := ItemsFromInline(msg)
	if len(items) != 3 || items[0].Kind != "user" || !strings.HasPrefix(items[0].Text, "run /deploy then\n/test") ||
		items[1].Kind != "assistant" || !strings.HasPrefix(items[1].Text, "on it") || items[2].Text != "thanks" {
		t.Fatalf("items: %+v", items)
	}
}

func TestInlineLeavesOrdinaryMessagesAlone(t *testing.T) {
	for _, text := range []string{"hello", "  spaced", ""} {
		if StripInline(text) != text || InlineFrom(text) != "" || ItemsFromInline(text) != nil {
			t.Fatalf("%q was changed", text)
		}
	}
}

func TestItemsFromAWrittenBrief(t *testing.T) {
	items := ItemsFromInline(WrapInline("One", "Finish the auth work", "go"))
	if len(items) != 1 || items[0].Kind != "assistant" || items[0].Text != "Finish the auth work" {
		t.Fatalf("items: %+v", items)
	}
}
