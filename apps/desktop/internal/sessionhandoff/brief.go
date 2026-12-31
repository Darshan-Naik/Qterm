// Package sessionhandoff builds conversation briefs for handing work between sessions.
package sessionhandoff

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	// MaxChars is how long a brief may be: past it parts of the conversation
	// are left out, so it fits in the reader's context with room to work.
	MaxChars = 120_000
	// MaxInlineChars is the same for a brief that rides on a chat message.
	MaxInlineChars  = 64_000
	maxMessageChars = 12_000
	maxSummaryChars = 300
)

// Source is the conversation being handed over.
type Source struct {
	SessionID string
	Name      string
	Cwd       string
	// Agent is the name of the agent that held it.
	Agent string
}

// Options shape a brief for its reader.
type Options struct {
	// Limit is the most characters of conversation it holds; 0 is MaxChars.
	Limit int
	// CanLookUp: the reader has the app's tools, so it is told how to read
	// what was left out.
	CanLookUp bool
}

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

// ReadFilePrompt tells a receiver without control tools where to read the hand-off file.
func ReadFilePrompt(path, instructions string) string {
	path = strings.TrimSpace(path)
	instructions = strings.TrimSpace(instructions)
	if path == "" {
		return instructions
	}
	var b strings.Builder
	b.WriteString("Read the hand-off file at \"")
	b.WriteString(path)
	b.WriteString("\", then follow these instructions:\n\n")
	b.WriteString(instructions)
	return b.String()
}

func clip(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	cut := limit
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return fmt.Sprintf("%s\n[… %d more characters left out]", text[:cut], len(text)-cut)
}

func renderItem(item Item) string {
	switch item.Kind {
	case "user":
		attached := ""
		if item.ImageCount > 0 {
			attached = fmt.Sprintf("\n[%d attachment(s) not included]", item.ImageCount)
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
		for _, q := range slices.Sorted(maps.Keys(item.Answers)) {
			answers += "\n  - " + q + " → " + item.Answers[q]
		}
		return "- " + item.Name + ": " + clip(item.Summary, maxSummaryChars) + failed + answers
	default:
		return ""
	}
}

func isToolList(part string) bool { return strings.HasPrefix(part, "- ") }
func isUserPart(part string) bool { return strings.HasPrefix(part, "## User") }

// partsKept picks what to keep when it doesn't all fit. What was asked first
// and what was said last matter most, then the rest of the conversation from
// its end, and tool calls with the room that is left.
func partsKept(parts []string, limit int) map[int]bool {
	kept := make(map[int]bool, len(parts))
	room := limit
	add := func(at int) {
		if at < 0 || kept[at] {
			return
		}
		if size := len(parts[at]) + 2; size <= room {
			kept[at] = true
			room -= size
		}
	}
	lastOf := func(is func(string) bool) int {
		for at := len(parts) - 1; at >= 0; at-- {
			if is(parts[at]) {
				return at
			}
		}
		return -1
	}
	add(lastOf(isUserPart))
	add(lastOf(func(p string) bool { return !isToolList(p) }))
	add(slices.IndexFunc(parts, isUserPart))
	// What was being done at the end, unless the list alone is a big share.
	if at := lastOf(isToolList); at >= 0 && len(parts[at]) <= limit/8 {
		add(at)
	}
	for _, tools := range []bool{false, true} {
		for at := len(parts) - 1; at >= 0; at-- {
			if isToolList(parts[at]) == tools {
				add(at)
			}
		}
	}
	return kept
}

// Brief renders the conversation as markdown, less important parts left out
// when it is too long. Empty when there is nothing worth handing over.
func Brief(source Source, items []Item, opts Options) string {
	parts := make([]string, 0, len(items))
	for _, item := range items {
		text := renderItem(item)
		if text == "" {
			continue
		}
		// Consecutive tool calls read as one list.
		if n := len(parts); n > 0 && isToolList(text) && isToolList(parts[n-1]) {
			parts[n-1] += "\n" + text
			continue
		}
		parts = append(parts, text)
	}
	if !slices.ContainsFunc(parts, isUserPart) {
		return ""
	}
	limit := opts.Limit
	if limit <= 0 {
		limit = MaxChars
	}
	kept := partsKept(parts, limit)

	out := []string{
		"# Hand-off: " + source.Name,
		"This is a conversation between the user and another coding agent (" + source.Agent + "), in the directory `" + source.Cwd + "`. It is being handed to you. Its tool calls are listed by name only, without their output — read the files themselves for the current state, since some of its work may be on disk and some may not have happened.",
	}
	if dropped := len(parts) - len(kept); dropped > 0 {
		note := fmt.Sprintf("[%d part(s) of the conversation were left out for length, marked where they were.", dropped)
		if opts.CanLookUp && source.SessionID != "" {
			note += fmt.Sprintf(" When you need one, read it with the qterm read_session_output tool: sessionId %q, maxChars 20000, and `before` to go further back.", source.SessionID)
		}
		out = append(out, note+"]")
	}
	gap := 0
	closeGap := func() {
		if gap > 0 {
			out = append(out, fmt.Sprintf("[… %d left out]", gap))
		}
		gap = 0
	}
	for at, part := range parts {
		if !kept[at] {
			gap++
			continue
		}
		closeGap()
		out = append(out, part)
	}
	closeGap()
	return strings.Join(out, "\n\n")
}
