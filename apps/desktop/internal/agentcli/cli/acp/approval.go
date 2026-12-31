package acp

import (
	"slices"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// approvalFor is a call the agent asks permission for as the request the user
// is shown. All of it: the fields the app has names for, and beside them every
// other one the agent sent, since those run too. whose is the sub-agent asking,
// where it isn't the agent itself.
func approvalFor(raw jsonValue, options []jsonValue, whose string, harmless []string) core.ChatApproval {
	shape := shapeOf(raw)
	said := asString(raw["title"])
	title := firstOf(said, "Use a tool")
	switch {
	case shape.name == "Bash":
		title = "Run a command"
		if shape.summary != "" {
			title = "Run: " + shape.summary
		}
	case shape.edit && shape.summary != "":
		title = "Edit: " + shape.summary
	}
	if whose != "" {
		title = whose + ": " + title
	}

	input := map[string]any{}
	for key, value := range asRecord(shape.input) {
		input[key] = value
	}
	for key, value := range shape.rest {
		input[key] = value
	}
	// An input that isn't a set of fields is one, as it came.
	if sent := raw["rawInput"]; sent != nil {
		if _, fields := sent.(map[string]any); !fields {
			input["input"] = sent
		}
	}
	// Said already where it only repeats the command or the title.
	if details := detailsOf(raw); details != "" && details != shape.summary && details != said {
		key := "details"
		if _, taken := input[key]; taken {
			key = "details (from the agent)"
		}
		input[key] = details
	}

	id := asString(raw["toolCallId"])
	out := core.ChatApproval{
		ID: id, ItemID: id, ToolName: shape.name, Title: title, Input: input,
		CanAlwaysAllow: slices.ContainsFunc(options, func(opt jsonValue) bool { return asString(opt["kind"]) == "allow_always" }),
		// Its kind is the agent's word for it. It counts only when nothing in
		// the request could make it do more than look.
		ReadOnly: IsReadOnlyKind(asString(raw["kind"])) && chat.LooksOnly(shape.name, input),
	}
	if shape.name == "Bash" {
		out.Harmless = harmless
	}
	return out
}

// detailsOf is what the agent wrote on the call for whoever is asked about it.
func detailsOf(raw jsonValue) string {
	var lines []string
	for _, entry := range mapRecords(asArray(raw["content"])) {
		block := asRecord(entry["content"])
		if asString(entry["type"]) == "content" && asString(block["type"]) == "text" && asString(block["text"]) != "" {
			lines = append(lines, asString(block["text"]))
		}
	}
	return strings.Join(lines, "\n")
}

// sandboxFlags are the names agents give to leaving their sandbox, letters only.
var sandboxFlags = set("bypasssandbox", "disablesandbox", "dangerouslydisablesandbox", "withescalatedpermissions")

// leavesSandbox: the call asks to run outside the agent's sandbox. In auto
// that is always the user's to allow, however harmless the command reads.
func leavesSandbox(raw jsonValue) bool {
	for key, value := range asRecord(raw["rawInput"]) {
		name := strings.Map(func(r rune) rune {
			if r >= 'a' && r <= 'z' {
				return r
			}
			return -1
		}, strings.ToLower(key))
		if name == "sandboxpermissions" && value == "require_escalated" {
			return true
		}
		if sandboxFlags[name] && value != nil && value != false && value != "false" {
			return true
		}
	}
	return false
}
