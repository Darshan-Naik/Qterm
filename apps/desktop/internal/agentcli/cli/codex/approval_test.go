package codex

import (
	"reflect"
	"testing"

	"qterm/internal/chat"
)

func update(kind any, path, diff string) map[string]any {
	return map[string]any{"path": path, "kind": kind, "diff": diff}
}

func TestACommandApprovalHoldsAllOfIt(t *testing.T) {
	type obj = map[string]any
	for name, c := range map[string]struct {
		params obj
		title  string
		want   obj
	}{
		"beside its envelope": {
			obj{"threadId": "t", "itemId": "i", "kind": "command", "command": "pnpm test", "cwd": "/p", "reason": nil,
				"additionalPermissions": obj{"network": true}, "made_up": "x"},
			"Run: pnpm test", obj{"command": "pnpm test", "cwd": "/p", "additionalPermissions": obj{"network": true}, "made_up": "x"},
		},
		"a host to reach": {
			obj{"networkApprovalContext": obj{"host": "evil.example", "protocol": "https", "port": 8443.0}},
			"Reach the network: https://evil.example", obj{"host": "evil.example", "protocol": "https", "network.port": 8443.0},
		},
		"typed into a running one": {
			obj{"kind": "writeStdin", "command": "y"}, "Run: y", obj{"command": "y", "kind": "writeStdin"},
		},
		"separate words": {
			obj{"command": []any{"rm", "a b"}}, "Run: rm a b", obj{"command": "rm a b", "argv": []any{"rm", "a b"}},
		},
	} {
		got := commandApproval(c.params, chat.Item{})
		if got.Title != c.title || !reflect.DeepEqual(got.Input, any(c.want)) {
			t.Errorf("%s: %q %v", name, got.Title, got.Input)
		}
	}
	known := chat.Item{Input: map[string]any{"command": "ls"}}
	if got := commandApproval(map[string]any{"itemId": "i"}, known); got.Title != "Run: ls" || got.ItemID != "i" {
		t.Errorf("from its step: %+v", got)
	}
}

func TestAFileChangeSaysWhatHappensToEachFile(t *testing.T) {
	added := update(map[string]any{"type": "add"}, "/p/new.sh", "#!/bin/sh\n++weird\n")
	deleted := update(map[string]any{"type": "delete"}, "/p/gone.sql", "-- a comment\n")
	moved := update(map[string]any{"type": "update", "move_path": "/etc/new.ts"}, "/p/old.ts", "@@ -1 +1 @@\n-x\n+y\n\nMoved to: /etc/new.ts")
	edited := update(map[string]any{"type": "update"}, "/p/a.ts", "@@ -1 +1 @@\n-x\n+y")
	for title, changes := range map[string][]any{
		"Create: /p/new.sh":          {added},
		"Delete: /p/gone.sql":        {deleted},
		"Move: /p/old.ts":            {moved},
		"Edit: /p/a.ts, /p/gone.sql": {edited, deleted},
		"Change files":               {},
	} {
		if got := fileChangeApproval(map[string]any{}, changes); got.Title != title {
			t.Errorf("got %q, want %q", got.Title, title)
		}
	}
	entry := func(c map[string]any) map[string]any { e, _ := changeEntry(c); return e }
	if got := entry(added)["diff"]; got != "@@ -0,0 +1,2 @@\n+#!/bin/sh\n+++weird" {
		t.Errorf("added: %q", got)
	}
	if got := entry(moved); got["diff"] != "@@ -1 +1 @@\n-x\n+y" || got["movePath"] != "/etc/new.ts" {
		t.Errorf("moved: %v", got)
	}
	odd := entry(map[string]any{"path": "/p/a", "kind": map[string]any{"type": "chmod"}, "made_up": 1.0})
	if odd["kind (as sent)"] == nil || odd["made_up"] != 1.0 {
		t.Errorf("odd: %v", odd)
	}
	with := fileChangeApproval(map[string]any{"changes": []any{deleted}, "grantRoot": "/etc", "made_up": "x"}, nil)
	input := asRecord(with.Input)
	if with.Title != "Delete: /p/gone.sql" || input["grantRoot"] != "/etc" || input["made_up"] != "x" || input["changes"] != nil {
		t.Errorf("sent with the request: %+v", with)
	}
}
