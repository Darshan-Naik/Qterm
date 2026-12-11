package acp

import (
	"testing"

	"qterm/internal/chat"
)

func TestTimelineMessageChunks(t *testing.T) {
	var items []chat.Item
	tl := newTimeline(func(item chat.Item) { items = append(items, item) }, false, "t")
	if !tl.apply(jsonValue{
		"sessionUpdate": "agent_message_chunk",
		"content":       map[string]any{"type": "text", "text": "Hello "},
	}) {
		t.Fatal("expected handled")
	}
	if !tl.apply(jsonValue{
		"sessionUpdate": "agent_message_chunk",
		"content":       map[string]any{"type": "text", "text": "world"},
	}) {
		t.Fatal("expected handled")
	}
	if len(items) != 2 {
		t.Fatalf("got %d items", len(items))
	}
	if items[1].Text != "Hello world" {
		t.Fatalf("text=%q", items[1].Text)
	}
}

func TestTimelineToolExecute(t *testing.T) {
	var items []chat.Item
	tl := newTimeline(func(item chat.Item) { items = append(items, item) }, false, "t")
	tl.apply(jsonValue{
		"sessionUpdate": "tool_call",
		"toolCallId":    "1",
		"kind":          "execute",
		"title":         "ls",
		"status":        "completed",
		"rawInput":      map[string]any{"command": "ls -la"},
	})
	if len(items) != 1 || items[0].Name != "Bash" || items[0].Summary != "ls -la" {
		t.Fatalf("%+v", items)
	}
	if items[0].Status != "done" {
		t.Fatalf("status=%s", items[0].Status)
	}
}

func TestToToolItemReadOnly(t *testing.T) {
	item := toToolItem(jsonValue{
		"toolCallId": "r1",
		"kind":       "read",
		"status":     "completed",
		"rawInput":   map[string]any{"path": "/tmp/a.go"},
	})
	if item.Name != "Read" || item.Summary != "/tmp/a.go" {
		t.Fatalf("%+v", item)
	}
}
