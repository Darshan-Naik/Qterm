package mcp

import "testing"

func TestParseListOutput(t *testing.T) {
	stdout := "" +
		"account.example Figma: https://mcp.example/mcp - ! Needs authentication\n" +
		"plugin:pack:tools: https://pack.example/mcp (HTTP) - ✔ Connected\n" +
		"sentry: http://sentry.example/mcp - ✗ Failed to connect\n" +
		"local: stdio://tools - Connected\n"
	got := ParseListOutput(stdout, "agent")
	if len(got) != 4 {
		t.Fatalf("len=%d %#v", len(got), got)
	}
	if got[0].Kind != KindConnector || got[0].Name != "Figma" || got[0].Status != LiveNeedsAuth {
		t.Fatalf("connector %#v", got[0])
	}
	if got[1].Kind != KindPlugin || got[1].Name != "tools" || got[1].Plugin != "pack" || got[1].Status != LiveConnected {
		t.Fatalf("plugin %#v", got[1])
	}
	if got[2].Kind != KindServer || got[2].Status != LiveFailed {
		t.Fatalf("failed %#v", got[2])
	}
	if got[3].Status != LiveConnected || got[3].AuthCommand != "" {
		t.Fatalf("stdio %#v", got[3])
	}
}
