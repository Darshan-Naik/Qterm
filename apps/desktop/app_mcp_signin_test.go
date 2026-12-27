package main

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestMcpServerLogIsReadWhereTheSessionRuns(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CACHE_HOME", "")
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Cwd: "/w/app", AgentCLI: "claude"}, {ID: "g", Cwd: "/w/app", AgentCLI: "gemini"}}
	})
	if got := a.McpServerLog("s", "", "", "gh"); got.Folder != "" || got.Lines == nil || len(got.Lines) != 0 {
		t.Fatalf("nothing logged yet: %+v", got)
	}
	_, keeper := a.mcpPlace("s", "", "")
	dir := keeper.MCPLogDir("/w/app", "gh")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "1.jsonl"), []byte(`{"error":"spawn ENOENT"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	got := a.McpServerLog("s", "", "", "gh")
	if got.Folder != dir || len(got.Lines) != 1 || !got.Lines[0].Error {
		t.Fatalf("got %+v", got)
	}
	if a.keepsServerLogs("g") || len(a.McpServerLog("g", "", "", "gh").Lines) != 0 {
		t.Fatal("an agent that keeps no logs has none to show")
	}
}

func TestMcpSignInIsOverOnce(t *testing.T) {
	a := &App{}
	mcpSignIns.mu.Lock()
	mcpSignIns.terms["t"] = McpSignIn{Server: "gh"}
	mcpSignIns.mu.Unlock()
	a.mcpSignInFinished("other", 0, false)
	a.mcpSignInFinished("t", 0, true) // the terminal was closed on it
	mcpSignIns.mu.Lock()
	defer mcpSignIns.mu.Unlock()
	if len(mcpSignIns.terms) != 0 {
		t.Fatalf("still waiting: %v", mcpSignIns.terms)
	}
}
