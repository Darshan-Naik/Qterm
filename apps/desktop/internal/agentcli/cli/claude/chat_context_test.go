package claude

import (
	"encoding/json"
	"testing"
)

func TestContextBreakdownReadsCategoriesAndDetails(t *testing.T) {
	var usage jsonObj
	raw := `{
		"totalTokens": 52000, "maxTokens": 200000, "model": "claude-x",
		"categories": [
			{"name": "System prompt", "tokens": 3000},
			{"name": "Messages", "tokens": 40000},
			{"name": "MCP tools", "tokens": 0},
			{"name": "Autocompact buffer", "tokens": 45000},
			{"name": "Free space", "tokens": 103000},
			{"name": "Deferred tools", "tokens": 900, "isDeferred": true}
		],
		"mcpTools": [
			{"name": "mcp__qterm__spawn", "serverName": "qterm", "tokens": 400},
			{"name": "mcp__qterm__big", "serverName": "qterm", "tokens": 900},
			{"name": "mcp__x__lazy", "serverName": "x", "tokens": 50, "isLoaded": false}
		],
		"agents": [{"agentType": "reviewer", "tokens": 120}],
		"skills": {"skillFrontmatter": [{"name": "deploy", "tokens": 80}]}
	}`
	if err := json.Unmarshal([]byte(raw), &usage); err != nil {
		t.Fatal(err)
	}
	b := contextBreakdown(usage)
	if b == nil || b.Used != 52000 || b.Max != 200000 || b.Model != "claude-x" {
		t.Fatalf("totals: %+v", b)
	}
	kinds := map[string]string{}
	for _, r := range b.Rows {
		kinds[r.Label] = r.Kind
	}
	if len(b.Rows) != 5 || kinds["Messages"] != "used" || kinds["Autocompact buffer"] != "reserved" ||
		kinds["Free space"] != "free" || kinds["Deferred tools"] != "deferred" {
		t.Fatalf("rows: %+v", b.Rows)
	}
	if len(b.Details) != 3 || b.Details[0].Label != "MCP tools" {
		t.Fatalf("details: %+v", b.Details)
	}
	tools := b.Details[0].Items
	if len(tools) != 2 || tools[0].Name != "qterm · big" || tools[1].Name != "qterm · spawn" {
		t.Fatalf("tools, loaded only and largest first: %+v", tools)
	}
}

func TestContextBreakdownNeedsALimit(t *testing.T) {
	if contextBreakdown(jsonObj{"totalTokens": 10.0}) != nil {
		t.Fatal("no limit, nothing to measure against")
	}
}
