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

func TestTimelinePlanUpdates(t *testing.T) {
	var items []chat.Item
	tl := newTimeline(func(item chat.Item) { items = append(items, item) }, false, "t")
	if !tl.apply(jsonValue{
		"sessionUpdate": "plan",
		"entries": []any{
			map[string]any{"content": "Audit branch", "status": "completed"},
			map[string]any{"content": "Fix shell", "status": "in_progress"},
			map[string]any{"content": "Verify build", "status": "pending"},
		},
	}) {
		t.Fatal("expected plan handled")
	}
	if len(items) != 1 {
		t.Fatalf("got %d items", len(items))
	}
	p := items[0]
	if p.Kind != "plan" || len(p.Steps) != 3 || p.Status != "running" {
		t.Fatalf("unexpected plan item: %+v", p)
	}
	if p.Steps[0].Status != "done" || p.Steps[1].Status != "in_progress" || p.Steps[2].Status != "pending" {
		t.Fatalf("unexpected steps: %+v", p.Steps)
	}

	// Tool call update_steps updates the same turn plan ID in-place.
	tl.apply(jsonValue{
		"sessionUpdate": "tool_call",
		"toolCallId":    "c1",
		"title":         "update_steps",
		"status":        "completed",
		"rawInput": map[string]any{
			"steps": []any{
				map[string]any{"title": "Audit branch", "status": "done"},
				map[string]any{"title": "Fix shell", "status": "done"},
				map[string]any{"title": "Verify build", "status": "done"},
			},
		},
	})
	if len(items) != 2 || items[1].ID != items[0].ID || items[1].Kind != "plan" || items[1].Status != "done" {
		t.Fatalf("expected updated plan with same ID: %+v", items)
	}
}

func TestTimelineIncrementalTasks(t *testing.T) {
	var items []chat.Item
	tl := newTimeline(func(item chat.Item) { items = append(items, item) }, false, "t")
	tl.apply(jsonValue{
		"sessionUpdate": "tool_call",
		"toolCallId":    "tc1",
		"title":         "TaskCreate",
		"rawInput":      map[string]any{"subject": "Inspect layout", "status": "in_progress"},
	})
	tl.apply(jsonValue{
		"sessionUpdate": "tool_call",
		"toolCallId":    "tc2",
		"title":         "TaskCreate",
		"rawInput":      map[string]any{"subject": "Polish plan card", "status": "pending"},
	})
	tl.apply(jsonValue{
		"sessionUpdate": "tool_call",
		"toolCallId":    "tu1",
		"title":         "TaskUpdate",
		"rawInput":      map[string]any{"taskId": "1", "status": "completed"},
	})
	if len(items) != 3 {
		t.Fatalf("got %d items", len(items))
	}
	last := items[len(items)-1]
	if last.Kind != "plan" || len(last.Steps) != 2 {
		t.Fatalf("unexpected plan: %+v", last)
	}
	if last.Steps[0].Status != "done" || last.Steps[1].Status != "pending" {
		t.Fatalf("unexpected statuses: %+v", last.Steps)
	}
}

func TestEditsShowTheirChange(t *testing.T) {
	diff := func(path string, old any) map[string]any {
		return map[string]any{"type": "diff", "path": path, "oldText": old, "newText": "b"}
	}
	cases := []struct {
		name    string
		content []any
		tool    string
		key     string
	}{
		{"one change", []any{diff("a", "a")}, "Edit", "old_string"},
		{"new file", []any{diff("a", nil)}, "Write", "content"},
		{"several changes", []any{diff("a", "x"), diff("a", "y")}, "Edit", "edits"},
		{"several files", []any{diff("a", "x"), diff("b", "y")}, "Edit", "files"},
	}
	for _, c := range cases {
		item := toToolItem(jsonValue{"kind": "edit", "content": c.content})
		if input, _ := item.Input.(map[string]any); item.Name != c.tool || input[c.key] == nil || input["file_path"] != "a" {
			t.Errorf("%s: %+v", c.name, item)
		}
	}
	for status, want := range map[string]string{"completed": "", "failed": "no such file"} {
		item := toToolItem(jsonValue{"kind": "edit", "status": status, "content": []any{
			map[string]any{"type": "content", "content": map[string]any{"type": "text", "text": "no such file"}}}})
		if item.Result != want {
			t.Errorf("%s: result %q", status, item.Result)
		}
	}
}
