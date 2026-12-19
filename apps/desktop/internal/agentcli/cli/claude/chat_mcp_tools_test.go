package claude

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestToggleAndListMCPTools(t *testing.T) {
	h := newHarness(t)
	h.replies["mcp_toggle"] = jsonObj{}
	if err := h.c.ToggleMCP("gh", false); err != nil {
		t.Fatal(err)
	}
	req := rec(h.waitWritten(t, controlRequest("mcp_toggle"))["request"])
	if str(req["serverName"]) != "gh" || req["enabled"] != false {
		t.Fatalf("toggle request: %v", req)
	}
	h.replies["mcp_status"] = jsonObj{"mcpServers": []any{
		jsonObj{"name": "other", "tools": []any{jsonObj{"name": "x"}}},
		jsonObj{"name": "gh", "tools": []any{
			jsonObj{"name": "mcp__gh__issues", "description": "List issues"},
			jsonObj{"name": "pulls"},
		}},
	}}
	tools, err := h.c.MCPTools("gh")
	if err != nil || len(tools) != 2 || tools[0].Name != "issues" || tools[0].Description != "List issues" || tools[1].Name != "pulls" {
		t.Fatalf("tools: %+v %v", tools, err)
	}
}

func TestMCPToolPermissions(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	cwd := t.TempDir()
	os.MkdirAll(filepath.Join(home, ".claude"), 0o755)
	os.WriteFile(filepath.Join(home, ".claude", "settings.json"), []byte(`{"permissions":{"allow":["mcp__claude_ai_Linear__*"],"deny":["mcp__claude_ai_Linear__delete"]}}`), 0o644)
	p := chatProvider{}
	got, _ := p.ReadMCPToolPermissions(cwd, "claude.ai Linear")
	if got["*"] != core.MCPToolAllow || got["delete"] != core.MCPToolBlocked {
		t.Fatalf("read: %v", got)
	}
	local := filepath.Join(cwd, ".claude", "settings.local.json")
	os.MkdirAll(filepath.Dir(local), 0o755)
	os.WriteFile(local, []byte(`{"model":"x","permissions":{"ask":["mcp__claude_ai_Linear__create"]}}`), 0o644)
	if err := p.SetMCPToolPermission(cwd, "claude.ai Linear", "create", core.MCPToolBlocked); err != nil {
		t.Fatal(err)
	}
	var saved map[string]any
	b, _ := os.ReadFile(local)
	json.Unmarshal(b, &saved)
	perms := rec(saved["permissions"])
	if saved["model"] != "x" || len(arr(perms["ask"])) != 0 || len(arr(perms["deny"])) != 1 {
		t.Fatalf("saved: %s", b)
	}
	if got, _ := p.ReadMCPToolPermissions(cwd, "claude.ai Linear"); got["create"] != core.MCPToolBlocked {
		t.Fatalf("after set: %v", got)
	}
	if err := p.SetMCPToolPermission(cwd, "claude.ai Linear", "create", ""); err != nil {
		t.Fatal(err)
	}
	if got, _ := p.ReadMCPToolPermissions(cwd, "claude.ai Linear"); got["create"] != "" {
		t.Fatalf("cleared: %v", got)
	}
}
