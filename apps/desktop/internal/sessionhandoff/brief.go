// Package sessionhandoff builds conversation briefs for handing work between sessions.
package sessionhandoff

import (
	"strings"
)

const (
	maxBriefChars   = 120_000
	maxMessageChars = 12_000
)

// Item is one timeline entry used to build a hand-off brief.
type Item struct {
	Kind       string // user | assistant | tool
	Text       string
	Name       string
	Summary    string
	Status     string
	ImageCount int
	Answers    map[string]string
}

// PromptNew is what a fresh receiver is told.
const PromptNew = "You are taking over a task from another coding agent that had to stop. Read the hand-off first, check the current state of the files it mentions, then tell me in a few lines where things stand and what you will do next — and wait for me to confirm before changing anything."

// PromptExisting is what a session that already has work is told.
const PromptExisting = "I am handing you the conversation from another session, as context for what we do next. Read the hand-off, then tell me in a few lines what it covers and how it bears on your current work — and wait for me to say what to do with it before changing anything."

// ReadToolPrompt tells the receiver how to load a hand-off via the control tool.
func ReadToolPrompt(handoffID, instructions string) string {
	handoffID = strings.TrimSpace(handoffID)
	instructions = strings.TrimSpace(instructions)
	if handoffID == "" {
		return instructions
	}
	var b strings.Builder
	b.WriteString("Call the read_handoff tool with id \"")
	b.WriteString(handoffID)
	b.WriteString("\" to load the hand-off, then follow these instructions:\n\n")
	b.WriteString(instructions)
	return b.String()
}

func clip(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	return text[:limit] + "\n[… " + itoa(len(text)-limit) + " more characters left out]"
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}

func renderItem(item Item) string {
	switch item.Kind {
	case "user":
		attached := ""
		if item.ImageCount > 0 {
			attached = "\n[" + itoa(item.ImageCount) + " attachment(s) not included]"
		}
		return "## User\n\n" + clip(item.Text, maxMessageChars) + attached
	case "assistant":
		if strings.TrimSpace(item.Text) == "" {
			return ""
		}
		return "## Agent\n\n" + clip(item.Text, maxMessageChars)
	case "tool":
		failed := ""
		if item.Status == "error" {
			failed = " (failed)"
		}
		answers := ""
		for q, a := range item.Answers {
			answers += "\n  - " + q + " → " + a
		}
		return "- " + item.Name + ": " + clip(item.Summary, 300) + failed + answers
	default:
		return ""
	}
}

// Brief renders the conversation as markdown. Empty when there is nothing worth handing over.
func Brief(sourceName, cwd, fromAgent string, items []Item) string {
	return BriefWithin(sourceName, cwd, fromAgent, items, maxBriefChars)
}

// BriefWithin is Brief keeping only the latest parts that fit in limit
// characters.
func BriefWithin(sourceName, cwd, fromAgent string, items []Item, limit int) string {
	parts := make([]string, 0, len(items))
	for _, item := range items {
		text := renderItem(item)
		if text == "" {
			continue
		}
		if strings.HasPrefix(text, "- ") && len(parts) > 0 && strings.HasPrefix(parts[len(parts)-1], "- ") {
			parts[len(parts)-1] = parts[len(parts)-1] + "\n" + text
			continue
		}
		parts = append(parts, text)
	}
	hasUser := false
	for _, p := range parts {
		if strings.HasPrefix(p, "## User") {
			hasUser = true
			break
		}
	}
	if !hasUser {
		return ""
	}

	kept := make([]string, 0, len(parts))
	size := 0
	for i := len(parts) - 1; i >= 0; i-- {
		size += len(parts[i]) + 2
		if size > limit && len(kept) > 0 {
			break
		}
		kept = append([]string{parts[i]}, kept...)
	}
	dropped := len(parts) - len(kept)

	var b strings.Builder
	b.WriteString("# Hand-off: ")
	b.WriteString(sourceName)
	b.WriteString("\n\nThis is a conversation between the user and another coding agent (")
	b.WriteString(fromAgent)
	b.WriteString("), in the directory `")
	b.WriteString(cwd)
	b.WriteString("`. It is being handed to you. Its tool calls are listed by name only, without their output — read the files themselves for the current state, since some of its work may be on disk and some may not have happened.")
	if dropped > 0 {
		b.WriteString("\n\n[The earliest ")
		b.WriteString(itoa(dropped))
		b.WriteString(" part(s) of the conversation were left out for length.]")
	}
	for _, p := range kept {
		b.WriteString("\n\n")
		b.WriteString(p)
	}
	return b.String()
}
