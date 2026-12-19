package main

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestSearchSessionConversations(t *testing.T) {
	a := testLifecycleApp(t)
	home, _ := os.UserHomeDir()
	dir := filepath.Join(home, ".claude", "projects", "-repo")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(dir, "c1.jsonl"), []byte(`{"message":"ERROR: flaky login test"}`+"\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "c2.jsonl"), []byte(`{"message":"refactor billing"}`+"\n"), 0o644)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "live", AgentCLI: "claude", AgentSessionID: "c1"},
			{ID: "archived", AgentCLI: "claude", AgentSessionID: "c2", Archived: true},
			{ID: "shell"},
		}
	})
	if got := a.SearchSessionConversations("flaky login"); len(got) != 1 || got[0] != "live" {
		t.Fatalf("got %v", got)
	}
	if got := a.SearchSessionConversations("BILLING"); len(got) != 1 || got[0] != "archived" {
		t.Fatalf("got %v", got)
	}
	if got := a.SearchSessionConversations("ab"); len(got) != 0 {
		t.Fatalf("short query searched: %v", got)
	}
}

func TestHistoryConversationSearchAndDelete(t *testing.T) {
	a := testLifecycleApp(t)
	home, _ := os.UserHomeDir()
	// Mark the agent connected so its history is searched.
	plugin := filepath.Join(home, ".claude", "plugins")
	_ = os.MkdirAll(plugin, 0o755)
	dir := filepath.Join(home, ".claude", "projects", "-repo")
	_ = os.MkdirAll(dir, 0o755)
	_ = os.WriteFile(filepath.Join(dir, "deep-1.jsonl"),
		[]byte(`{"type":"user","message":{"content":"hello"}}`+"\n"+`{"type":"assistant","message":"see PR https://example.test/pull/77"}`+"\n"), 0o644)
	got := a.searchHistoryConversations("pull/77", "claude", nil)
	if len(got) == 1 && got[0].ID != "deep-1" {
		t.Fatalf("got %+v", got)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", AgentCLI: "claude", AgentSessionID: "held"}}
	})
	if err := a.DeleteAgentHistory("claude", "held"); err == nil {
		t.Fatal("expected refusal for a conversation a session holds")
	}
	if err := a.DeleteAgentHistory("claude", "deep-1"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "deep-1.jsonl")); !os.IsNotExist(err) {
		t.Fatal("transcript left")
	}
}
