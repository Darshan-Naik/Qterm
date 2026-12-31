package pi

import (
	"strings"

	"qterm/internal/chat"
)

const resultKept = 20_000

// Pi's own tools under the names the timeline has verbs and icons for.
var toolNames = map[string]string{
	"bash": "Bash", "shell": "Bash", "read": "Read", "ls": "Read",
	"edit": "Edit", "write": "Write", "grep": "Grep", "find": "Glob",
}

// Which arguments sum up a call, best first.
var summaryKeys = map[string][]string{
	"Bash": {"command"}, "Read": {"path", "file_path"}, "Edit": {"path", "file_path"},
	"Write": {"path", "file_path"}, "Grep": {"pattern", "query", "path"}, "Glob": {"pattern", "query", "path"},
}

func toolItem(id, rawName string, args map[string]any, status string) chat.Item {
	name := toolNames[strings.ToLower(rawName)]
	if name == "" {
		name = rawName
	}
	if name == "" {
		name = "Tool"
	}
	keys, known := summaryKeys[name]
	if !known {
		keys = []string{"path", "command"}
	}
	item := chat.Item{Kind: "tool", ID: id, Name: name, Status: status}
	for _, key := range keys {
		if item.Summary = str(args[key]); item.Summary != "" {
			break
		}
	}
	if len(args) > 0 {
		item.Input = toolInput(name, args)
	}
	return item
}

// toolInput gives an edit the field names the diff view reads.
func toolInput(name string, args map[string]any) map[string]any {
	if name != "Edit" {
		return args
	}
	out := make(map[string]any, len(args))
	for k, v := range args {
		out[k] = v
	}
	rename := func(m map[string]any, from, to string) {
		if v, ok := m[from]; ok {
			delete(m, from)
			m[to] = v
		}
	}
	rename(out, "oldText", "old_string")
	rename(out, "newText", "new_string")
	if edits := arr(args["edits"]); len(edits) > 0 {
		list := make([]any, 0, len(edits))
		for _, e := range edits {
			edit := map[string]any{}
			for k, v := range rec(e) {
				edit[k] = v
			}
			rename(edit, "oldText", "old_string")
			rename(edit, "newText", "new_string")
			list = append(list, edit)
		}
		out["edits"] = list
	}
	return out
}

// contentBlocks extracts the content array from a tool result payload.
func contentBlocks(v any) []any {
	if blocks, ok := v.([]any); ok {
		return blocks
	}
	return arr(rec(v)["content"])
}

// contentText is the text of a tool's result, however it is wrapped.
func contentText(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	blocks := contentBlocks(v)
	var parts []string
	for _, b := range blocks {
		if block := rec(b); str(block["type"]) == "text" && str(block["text"]) != "" {
			parts = append(parts, str(block["text"]))
		}
	}
	if len(parts) > 0 {
		return strings.Join(parts, "\n")
	}
	if text := str(rec(v)["text"]); text != "" {
		return text
	}
	return str(rec(v)["error"])
}

func tail(text string) string {
	if len(text) <= resultKept {
		return text
	}
	return "…" + strings.ToValidUTF8(text[len(text)-resultKept:], "")
}
