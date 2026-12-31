package codex

import (
	"fmt"
	"strings"

	"qterm/internal/chat"
)

// The server's requests as the ones the user is shown. Everything it sends
// goes on: what the app has names for under those, the rest as it came.

// envelope is what only says which request it is, how it may be answered, or
// repeats the command as the server parsed it for display.
var envelope = map[string]bool{
	"threadId": true, "turnId": true, "itemId": true, "approvalId": true, "callId": true,
	"startedAtMs": true, "availableDecisions": true, "commandActions": true,
}

// addRest puts every field the request hasn't placed beside what it shows.
// Null is how the server leaves a field out.
func addRest(shown, params map[string]any, placed ...string) {
	skip := map[string]bool{}
	for _, key := range placed {
		skip[key] = true
	}
	for key, value := range params {
		if envelope[key] || skip[key] || value == nil {
			continue
		}
		if _, clash := shown[key]; clash {
			key += " (as sent)"
		}
		shown[key] = value
	}
}

// commandApproval is a command to run, or a host to reach. known is its step
// in the timeline, where the request doesn't repeat the command.
func commandApproval(params map[string]any, known chat.Item) chat.Approval {
	shown := map[string]any{}
	command := asString(params["command"])
	if words := asArray(params["command"]); len(words) > 0 {
		// Joined into one line, its words are no longer told apart.
		parts := make([]string, len(words))
		for i, w := range words {
			parts[i] = fmt.Sprint(w)
		}
		command, shown["argv"] = strings.Join(parts, " "), words
	}
	if command == "" {
		command = asString(asRecord(known.Input)["command"])
	}
	if command != "" {
		shown["command"] = command
	}
	if cwd := asString(params["cwd"]); cwd != "" {
		shown["cwd"] = cwd
	}
	network := asRecord(params["networkApprovalContext"])
	for key, value := range network {
		switch {
		case value == nil:
		case key == "host" || key == "protocol":
			shown[key] = value
		default:
			shown["network."+key] = value
		}
	}
	// "command" is what every such request is unless it says otherwise.
	if kind := params["kind"]; kind != nil && kind != "command" {
		shown["kind"] = kind
	}
	title := "Run a command"
	if command != "" {
		title = "Run: " + command
	} else if host := asString(network["host"]); host != "" {
		title = "Reach the network: "
		if protocol := asString(network["protocol"]); protocol != "" {
			title += protocol + "://"
		}
		title += host
	}
	addRest(shown, params, "command", "cwd", "reason", "networkApprovalContext", "kind")
	return chat.Approval{
		ID: approvalID("run", params), ItemID: asString(params["itemId"]), ToolName: "Bash",
		Title: title, Reason: asString(params["reason"]), Input: shown, CanAlwaysAllow: true,
	}
}

// fileChangeApproval is a change to files. changes are on the item the
// request points at; older servers sent them with the request.
func fileChangeApproval(params map[string]any, changes any) chat.Approval {
	placed := []string{"reason", "grantRoot"}
	if len(asArray(changes)) == 0 {
		changes = params["changes"]
		placed = append(placed, "changes")
	}
	shown, verb := changesInput(changes)
	if root := asString(params["grantRoot"]); root != "" {
		shown["grantRoot"] = root
	}
	addRest(shown, params, placed...)
	title := "Change files"
	if files, _ := shown["files"].([]string); len(files) > 0 {
		title = verb + ": " + strings.Join(files, ", ")
	}
	return chat.Approval{
		ID: approvalID("edit", params), ItemID: asString(params["itemId"]), ToolName: "Edit",
		Title: title, Reason: asString(params["reason"]), Input: shown, CanAlwaysAllow: true,
	}
}

// changesInput is what each change does: its path, what kind it is, where the
// file moves to and its diff. The verb is what they all are, or "Edit".
func changesInput(changes any) (input map[string]any, verb string) {
	input = map[string]any{}
	files := []string{}
	diffs := []any{}
	for _, c := range asArray(changes) {
		change := asRecord(c)
		entry, does := changeEntry(change)
		if path := asString(change["path"]); path != "" {
			files = append(files, path)
		}
		if verb == "" {
			verb = does
		} else if verb != does {
			verb = "Edit"
		}
		diffs = append(diffs, entry)
	}
	if len(files) > 0 {
		input["file_path"], input["files"] = files[0], files
	}
	if len(diffs) > 0 {
		input["diffs"] = diffs
	}
	return input, verb
}

func changeEntry(change map[string]any) (entry map[string]any, verb string) {
	// `{type: "update", move_path}`; a bare word from older servers.
	said := asRecord(change["kind"])
	kind := asString(said["type"])
	if kind == "" {
		kind = asString(change["kind"])
	}
	to := asString(said["move_path"])
	if to == "" {
		to = asString(said["movePath"])
	}
	diff := asString(change["diff"])
	entry = map[string]any{}
	if path := asString(change["path"]); path != "" {
		entry["path"] = path
	}
	verb = "Edit"
	switch kind {
	case "add":
		verb, diff = "Create", wholeFileHunk(diff, '+')
	case "delete":
		verb, diff = "Delete", wholeFileHunk(diff, '-')
	case "update":
	default:
		kind = ""
		if change["kind"] != nil {
			entry["kind (as sent)"] = change["kind"]
		}
	}
	if kind != "" {
		entry["kind"] = kind
	}
	if to != "" {
		verb, entry["movePath"] = "Move", to
		// The server writes where the file goes under its diff too.
		diff = strings.TrimRight(strings.TrimSuffix(strings.TrimRight(diff, "\n "), "Moved to: "+to), "\n ")
	}
	entry["diff"] = diff
	for key, value := range change {
		if key != "path" && key != "kind" && key != "diff" && value != nil {
			entry[key] = value
		}
	}
	return entry, verb
}
