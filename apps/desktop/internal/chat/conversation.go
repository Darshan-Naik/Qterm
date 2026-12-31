package chat

import (
	"strconv"
	"strings"

	"qterm/internal/sessionhandoff"
)

// A chat that moved to another agent is one conversation held in several
// records: each agent keeps only its own part. Read back, the parts go
// together with a divider where the conversation changed hands.

// Handoff marks the divider where a chat moved to another agent in place.
type Handoff struct {
	AgentID   string `json:"agentId"`
	AgentName string `json:"agentName"`
	Model     string `json:"model,omitempty"`
	// Who it was handed over by, where that is known.
	FromID    string `json:"fromId,omitempty"`
	FromName  string `json:"fromName,omitempty"`
	FromModel string `json:"fromModel,omitempty"`
}

// HandoffNotice is that divider.
func HandoffNotice(id string, to Handoff) Item {
	text := "Handed off"
	if to.FromName != "" {
		text += " from " + withModel(to.FromName, to.FromModel)
	}
	text += " to " + withModel(to.AgentName, to.Model)
	return Item{Kind: "notice", ID: id, Tone: "info", Text: text, Handoff: &to}
}

func withModel(name, model string) string {
	if model == "" {
		return name
	}
	return name + " · " + model
}

// Part is what one agent has on record of a conversation.
type Part struct {
	// Key tells the parts' items apart: two agents may number theirs alike.
	Key   string
	Agent Handoff
	Items []Item
}

// FirstMessage is the part's first user message as recorded, with any
// hand-off still in front of it.
func (p Part) FirstMessage() string {
	for _, it := range p.Items {
		if it.Kind == "user" {
			return it.Text
		}
	}
	return ""
}

// JoinParts is the whole conversation, oldest part first; the last is the
// session's current agent's.
func JoinParts(parts []Part) []Item {
	var out []Item
	for i, part := range parts {
		current := i == len(parts)-1
		// What came before is missing: the copy this agent was handed has it.
		var handed []sessionhandoff.Item
		if i == 0 || len(parts[i-1].Items) == 0 {
			handed = sessionhandoff.ItemsFromInline(part.FirstMessage())
		}
		for n, it := range handed {
			out = append(out, Item{Kind: it.Kind, ID: "handed:" + part.Key + ":" + strconv.Itoa(n), Text: it.Text, Earlier: it.Kind == "user"})
		}
		if len(out) > 0 && (i > 0 || len(handed) > 0) {
			out = append(out, HandoffNotice("handoff:"+part.Key, part.Agent))
		}
		for _, it := range part.Items {
			if it.Kind == "user" {
				it.Text = sessionhandoff.StripInline(it.Text)
			}
			if !current {
				it = asEarlier(it)
				it.ID = part.Key + ":" + it.ID
			}
			out = append(out, it)
		}
	}
	return out
}

// asEarlier is an item the current agent has no record of: a message that
// can be read but not rewound to or forked from.
func asEarlier(it Item) Item {
	if it.Kind == "user" {
		it.UUID = ""
		it.Earlier = true
	}
	return it
}

// Transcript is a conversation as plain text, for an agent reading another
// session.
func Transcript(items []Item) string {
	lines := make([]string, 0, len(items))
	for _, it := range items {
		if line := transcriptLine(it); line != "" {
			lines = append(lines, line)
		}
	}
	return strings.Join(lines, "\n\n")
}

func transcriptLine(it Item) string {
	switch it.Kind {
	case "user":
		return "> " + it.Text
	case "assistant", "report", "error":
		return it.Text
	case "tool":
		what := it.Name
		if it.Summary != "" {
			what += " " + it.Summary
		}
		return "[" + what + ": " + it.Status + "]"
	case "task":
		return "[background " + it.TaskKind + " " + it.Status + ": " + it.Text + "]"
	case "notice":
		return "[" + it.Text + "]"
	default:
		return ""
	}
}
