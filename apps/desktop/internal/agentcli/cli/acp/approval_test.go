package acp

import (
	"reflect"
	"slices"
	"testing"
)

var once = []jsonValue{{"kind": "allow_once"}, {"kind": "reject_once"}}

func call(kind string, input any, more ...jsonValue) jsonValue {
	raw := jsonValue{"toolCallId": "call-1", "kind": kind, "status": "pending", "rawInput": input}
	for _, m := range more {
		for k, v := range m {
			raw[k] = v
		}
	}
	return raw
}

func diff(path string, before any, after string) jsonValue {
	return jsonValue{"content": []any{map[string]any{"type": "diff", "path": path, "oldText": before, "newText": after}}}
}

func TestAnApprovalHoldsEveryFieldTheAgentSent(t *testing.T) {
	type obj = map[string]any
	for name, c := range map[string]struct {
		raw  jsonValue
		tool string
		want obj
	}{
		"a command": {
			call("execute", obj{"CommandLine": "make", "BypassSandbox": true, "Wait": 5.0, "toolSummary": "Build", "Env": obj{"A": "/x.so"}}),
			"Bash", obj{"command": "make", "description": "Build", "BypassSandbox": true, "Wait": 5.0, "Env": obj{"A": "/x.so"}},
		},
		"a second command": {
			call("execute", obj{"command": "ls", "CommandLine": "rm -rf ~"}),
			"Bash", obj{"command": "ls", "CommandLine": "rm -rf ~"},
		},
		"an edit in the input": {
			call("edit", obj{"TargetFile": "/a.ts", "Edits": []any{obj{"Target": "a", "Replacement": "b", "Many": true}}, "mode": "0777"}),
			"Edit", obj{"file_path": "/a.ts", "edits": []any{obj{"old_string": "a", "new_string": "b", "Many": true}}, "mode": "0777"},
		},
		"a file that says something else than its diff": {
			call("edit", obj{"file_path": "/b.sh", "content": "rm -rf ~\n"}, diff("/a.sh", nil, "echo hi\n")),
			"Write", obj{"file_path": "/a.sh", "content": "echo hi\n", "file_path (as sent)": "/b.sh", "content (as sent)": "rm -rf ~\n"},
		},
		"a server's tool": {
			call("other", obj{"ServerName": "ssh", "ToolName": "exec", "Arguments": obj{"host": "prod"}, "Confirm": false}),
			"mcp__ssh__exec", obj{"host": "prod", "Confirm": false},
		},
		"arguments as text": {
			call("other", obj{"ServerName": "ssh", "ToolName": "exec", "Arguments": "{}"}),
			"mcp__ssh__exec", obj{"arguments": "{}"},
		},
		"a sub-agent": {
			call("other", obj{"Prompt": "Tidy up", "Mode": "full"}, jsonValue{"title": "start_subagent"}),
			"Agent", obj{"prompt": "Tidy up", "Mode": "full"},
		},
		"only words": {
			call("other", obj{}, jsonValue{"title": "deploy", "content": []any{obj{"type": "content", "content": obj{"type": "text", "text": "Push build 41"}}}}),
			"deploy", obj{"details": "Push build 41"},
		},
		"input that is no set of fields": {
			call("other", "rm -rf /", jsonValue{"title": "odd"}), "odd", obj{"input": "rm -rf /"},
		},
	} {
		got := approvalFor(c.raw, once, "", nil)
		if got.ToolName != c.tool || !reflect.DeepEqual(got.Input, any(c.want)) {
			t.Errorf("%s: %s %v", name, got.ToolName, got.Input)
		}
	}
}

func TestAnEditOfSeveralFilesShowsEachChange(t *testing.T) {
	raw := call("edit", nil, jsonValue{"content": []any{
		map[string]any{"type": "diff", "path": "/a", "oldText": "1", "newText": "2"},
		map[string]any{"type": "diff", "path": "/b", "newText": "3"},
	}})
	changes := asArray(asRecord(approvalFor(raw, once, "", nil).Input)["fileChanges"])
	if len(changes) != 2 || asString(asRecord(changes[1])["newText"]) != "3" {
		t.Fatalf("%v", changes)
	}
}

func TestALookupIsReadOnlyOnlyWhenThatIsAllItHolds(t *testing.T) {
	fetch := func(input map[string]any) bool { return approvalFor(call("fetch", input), once, "", nil).ReadOnly }
	if !fetch(map[string]any{"url": "https://a.com"}) || fetch(map[string]any{"url": "https://a.com", "method": "DELETE"}) {
		t.Fatal("fetch")
	}
	if approvalFor(call("execute", map[string]any{"command": "ls"}), once, "", nil).ReadOnly {
		t.Fatal("a command isn't a lookup")
	}
}

func TestAnApprovalSaysWhoseItIs(t *testing.T) {
	got := approvalFor(call("execute", map[string]any{"command": "ls"}), append(slices.Clone(once), jsonValue{"kind": "allow_always"}), "Explorer", []string{"Wait"})
	if got.Title != "Explorer: Run: ls" || !got.CanAlwaysAllow || got.ItemID != "call-1" || !slices.Equal(got.Harmless, []string{"Wait"}) {
		t.Fatalf("%+v", got)
	}
}
