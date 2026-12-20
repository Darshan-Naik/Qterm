package agy

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFindChildMatchesTheLaunchRole(t *testing.T) {
	brain := t.TempDir()
	dir := filepath.Join(brain, "parent", ".system_generated", "subagents")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("a.json", `{"conversationId":"child-a","subagentDescriptor":{"role":"Reviewer","typeName":"self"}}`)
	write("b.json", `{"conversationId":"child-b","subagentDescriptor":{"role":"Researcher","typeName":"explorer"}}`)

	s := agySubagents{brainDir: func() string { return brain }}
	launch := map[string]any{"rawInput": map[string]any{"Role": "Researcher"}}
	child, ok := s.FindChild("parent", launch, map[string]struct{}{}, make(chan struct{}))
	if !ok || child.SessionID != "child-b" || child.Label != "Researcher" || child.AgentType != "explorer" {
		t.Fatalf("got %+v %v", child, ok)
	}
	// Claimed children are skipped; the only one left is taken with no role named.
	child, ok = s.FindChild("parent", map[string]any{}, map[string]struct{}{"child-b": {}}, make(chan struct{}))
	if !ok || child.SessionID != "child-a" || child.AgentType != "" {
		t.Fatalf("got %+v %v", child, ok)
	}
}

func TestReportOfOnlyTakesMessagesToTheParent(t *testing.T) {
	s := agySubagents{}
	call := map[string]any{"title": "send_message", "rawInput": map[string]any{"Recipient": "parent", "Message": "Done."}}
	if msg, ok := s.ReportOf(call, "PARENT"); !ok || msg != "Done." {
		t.Fatalf("got %q %v", msg, ok)
	}
	if _, ok := s.ReportOf(call, "other"); ok {
		t.Fatal("a message to someone else isn't a report")
	}
	if _, ok := s.ReportOf(map[string]any{"title": "run_command"}, "parent"); ok {
		t.Fatal("other calls aren't reports")
	}
	if !s.IsLaunch(map[string]any{"title": "invoke_subagent"}) || s.IsLaunch(map[string]any{"title": "view_file"}) {
		t.Fatal("launches are invoke_subagent calls")
	}
}
