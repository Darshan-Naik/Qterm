package agy

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestFindChild(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := filepath.Join(agyBrainDir(), "parent", ".system_generated", "subagents")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{
		"a.json": `{"conversationId":"child-a","subagentDescriptor":{"role":"Reader","typeName":"self"}}`,
		"b.json": `{"subagentDescriptor":{"role":"Writer","typeName":"coder"}}`,
		"c.json": `{"conv`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	s := subagents{}
	taken := func(ids ...string) func(string) bool {
		return func(id string) bool { return slices.Contains(ids, id) }
	}
	launch := func(role string) map[string]any { return map[string]any{"rawInput": map[string]any{"Role": role}} }

	got, ok := s.FindChild(context.Background(), "parent", launch("Writer"), taken())
	if !ok || got.SessionID != "b" || got.Label != "Writer" || got.AgentType != "coder" {
		t.Fatalf("%+v %v", got, ok)
	}
	// With the other one taken, the only new child is it.
	got, ok = s.FindChild(context.Background(), "parent", launch(""), taken("b"))
	if !ok || got.SessionID != "child-a" || got.AgentType != "" {
		t.Fatalf("%+v %v", got, ok)
	}
	done, cancel := context.WithCancel(context.Background())
	cancel()
	if got, ok := s.FindChild(done, "parent", launch(""), taken()); ok {
		t.Fatalf("picked %+v of two", got)
	}
}

func TestReports(t *testing.T) {
	s := subagents{}
	call := func(to string) map[string]any {
		return map[string]any{"title": "send_message", "rawInput": map[string]any{"Recipient": to, "Message": "done"}}
	}
	if text, ok := s.ReportOf(call("PARENT"), "parent"); !ok || text != "done" {
		t.Fatalf("%q %v", text, ok)
	}
	if _, ok := s.ReportOf(call("someone"), "parent"); ok {
		t.Fatal("took a message meant for another")
	}
	if !s.IsLaunch(map[string]any{"title": "Run invoke_subagent"}) || s.IsLaunch(map[string]any{"title": "ls"}) {
		t.Fatal("launch detection")
	}
}
