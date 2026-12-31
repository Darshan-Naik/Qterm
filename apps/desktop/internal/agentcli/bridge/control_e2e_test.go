package bridge

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"qterm/internal/control"
)

// e2eHost is the app side of the control socket for the end-to-end test.
// Methods the test doesn't reach fall through to the nil embedded Host.
type e2eHost struct {
	control.Host
	mu      sync.Mutex
	spawned []string
}

func (h *e2eHost) Caller(id string) (control.Caller, bool) {
	switch id {
	case "user-1":
		return control.Caller{SessionID: id, ProjectID: "p1", Role: control.RoleSession}, true
	case "bot-1":
		return control.Caller{SessionID: id, ProjectID: "home", Role: control.RoleBot, BotID: "b1"}, true
	}
	return control.Caller{}, false
}

func (h *e2eHost) ComputerUseEnabled() bool                { return false }
func (h *e2eHost) ListExtensionAgentTools() []control.Tool { return nil }
func (h *e2eHost) ListProjects(string) []control.ProjectView {
	return []control.ProjectView{{ID: "p1"}}
}
func (h *e2eHost) SpawnSession(caller string, args map[string]any) (control.SessionView, error) {
	h.mu.Lock()
	h.spawned = append(h.spawned, caller)
	h.mu.Unlock()
	return control.SessionView{SessionID: "child-1", ParentSessionID: caller, ProjectID: "p1"}, nil
}

func TestControlEndToEnd(t *testing.T) {
	host := &e2eHost{}
	srv := control.NewServer(tempSocket(t), host)
	if err := srv.Start(); err != nil {
		t.Fatal(err)
	}
	defer srv.Stop()

	p := startMCP(t, MCPConfig{SessionID: "user-1", ControlSocket: srv.Path(), BridgeURL: "http://127.0.0.1:1"})
	p.send(map[string]any{"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": map[string]any{"protocolVersion": "2024-11-05"}})
	hello, _ := p.reply(0)["result"].(map[string]any)
	guide, _ := hello["instructions"].(string)
	for _, needle := range []string{"update_settings", "add_project", "archive_session", "manage_orchestrator"} {
		if !strings.Contains(guide, needle) {
			t.Fatalf("initialize instructions missing %q: %q", needle, guide)
		}
	}
	p.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
	names := toolNames(t, p.reply(1))
	seen := map[string]int{}
	for _, n := range names {
		seen[n]++
	}
	for _, need := range []string{"spawn_session", "browser_open", "read_problems", "app_extension_list", "write_terminal", "list_projects", "remove_project"} {
		if seen[need] != 1 {
			t.Fatalf("%s listed %d times in %v", need, seen[need], names)
		}
	}
	for _, hidden := range []string{"bot_dispatch", "bot_express", "team_roster", "computer_click"} {
		if seen[hidden] != 0 {
			t.Fatalf("%s should be hidden from a user session", hidden)
		}
	}

	p.send(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/call",
		"params": map[string]any{"name": "spawn_session", "arguments": map[string]any{"prompt": "hi"}}})
	text, isErr := callText(p.reply(2))
	if isErr || !strings.Contains(text, `"sessionId": "child-1"`) {
		t.Fatalf("spawn_session: %q err=%v", text, isErr)
	}
	host.mu.Lock()
	if len(host.spawned) != 1 || host.spawned[0] != "user-1" {
		t.Fatalf("spawned by %v", host.spawned)
	}
	host.mu.Unlock()

	// Hidden tools are refused by the app, not only left out of the list.
	p.send(map[string]any{"jsonrpc": "2.0", "id": 3, "method": "tools/call",
		"params": map[string]any{"name": "bot_follow_session", "arguments": map[string]any{"sessionId": "x"}}})
	if text, isErr := callText(p.reply(3)); !isErr || !strings.Contains(text, "not available") {
		t.Fatalf("bot tool from a user session: %q", text)
	}

	// A bot can access both its bot tools and general terminal/project tools.
	bot := startMCP(t, MCPConfig{SessionID: "bot-1", ControlSocket: srv.Path(), BridgeURL: "http://127.0.0.1:1"})
	bot.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
	botTools := map[string]bool{}
	listed := bot.reply(1)
	for _, n := range toolNames(t, listed) {
		botTools[n] = true
	}
	// Nobody would think to look bot_express up, so it asks to be given up front.
	raw, _ := json.Marshal(listed)
	if !strings.Contains(string(raw), `"_meta":{"anthropic/alwaysLoad":true}`) {
		t.Fatal("bot_express isn't loaded up front")
	}
	if !botTools["write_terminal"] || !botTools["create_terminal"] || !botTools["remove_project"] || !botTools["bot_dispatch"] || !botTools["get_terminal_id"] || botTools["team_roster"] {
		t.Fatalf("bot tools %v", botTools)
	}

	// A session the app doesn't know has no app tools.
	stranger := startMCP(t, MCPConfig{SessionID: "nobody", ControlSocket: srv.Path(), BridgeURL: "http://127.0.0.1:1"})
	stranger.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/call",
		"params": map[string]any{"name": "list_projects"}})
	if text, isErr := callText(stranger.reply(1)); !isErr || !strings.Contains(text, "not known") {
		t.Fatalf("stranger: %q", text)
	}
}
