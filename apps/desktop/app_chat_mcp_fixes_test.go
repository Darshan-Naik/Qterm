package main

import (
	"strings"
	"testing"

	"qterm/internal/mcp"
)

func TestServerCallFixes(t *testing.T) {
	a := &App{}
	down := &mcp.ChatServer{Name: "claude.ai Linear", Label: "Linear", Status: mcp.LiveFailed}
	if got := a.serverCallFixes("s", "claude_ai_Linear", down, true, "boom"); len(got) != 1 || got[0].Kind != "reconnect" || got[0].Label != "Linear" {
		t.Fatalf("a failed server gets reconnect: %+v", got)
	}
	up := &mcp.ChatServer{Name: "gh", Status: mcp.LiveConnected}
	if got := a.serverCallFixes("s", "gh", up, true, "not found"); len(got) != 0 {
		t.Fatalf("a plain error on a healthy server gets nothing: %+v", got)
	}
	got := a.serverCallFixes("s", "gh", up, true, "HTTP 401 Unauthorized")
	if len(got) != 2 || got[0].Kind != "authenticate" || got[1].Kind != "reconnect" {
		t.Fatalf("a sign-in error gets authenticate then reconnect: %+v", got)
	}
	if got := a.serverCallFixes("s", "gh", nil, false, "token expired"); len(got) != 1 || got[0].Server != "gh" {
		t.Fatalf("an unlisted server is still named from the call: %+v", got)
	}
	if serverWireName("claude.ai Linear") != "claude_ai_Linear" {
		t.Fatal("wire name")
	}
}

func TestServersNotice(t *testing.T) {
	one := serversNotice("servers:x", []mcp.ChatServer{{Name: "gh", Status: mcp.LiveFailed, Detail: "spawn ENOENT"}}, false)
	if one.Text != "The tool server gh didn't connect: spawn ENOENT" || len(one.Fixes) != 1 {
		t.Fatalf("one: %+v", one)
	}
	logged := serversNotice("servers:x", []mcp.ChatServer{{Name: "gh", Status: mcp.LiveFailed}}, true)
	if len(logged.Fixes) != 2 || logged.Fixes[1].Kind != "logs" || logged.Fixes[1].Server != "gh" {
		t.Fatalf("logs: %+v", logged)
	}
	var many []mcp.ChatServer
	for _, n := range []string{"a", "b", "c", "d", "e"} {
		many = append(many, mcp.ChatServer{Name: n, Status: mcp.LiveFailed})
	}
	n := serversNotice("servers:x", many, true)
	if !strings.HasPrefix(n.Text, "5 tool servers didn't connect: a, b") || len(n.Fixes) != serverFixesShown {
		t.Fatalf("many: %+v", n)
	}
}
