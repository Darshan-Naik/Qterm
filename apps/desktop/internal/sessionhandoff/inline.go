package sessionhandoff

import (
	"regexp"
	"strings"
)

// The hand-off a chat's next agent gets when the agent is switched in place:
// it rides on the first message sent to that agent, which keeps it with the
// conversation in the agent's own record. It is taken out again wherever that
// message is shown.

const (
	inlineOpen  = "<qterm-handoff>"
	inlineClose = "</qterm-handoff>"
	// Between "/" and a word, it stops an agent running the word as a command.
	zeroWidth = "\u200b"
)

var (
	inlineRE     = regexp.MustCompile(inlineOpen + `[\s\S]*?` + inlineClose + `\s*`)
	inlineFromRE = regexp.MustCompile(`hand-off from (.+?)\. Use the conversation below`)
	commandRE    = regexp.MustCompile(`(^|\s)/(\w)`)
	gapRE        = regexp.MustCompile(`\n\n\[… \d+ left out\]`)
	sectionRE    = regexp.MustCompile(`(?:^|\n\n)## (User|Agent)\n\n`)
	toolListRE   = regexp.MustCompile(`\n\n- \S+: `)
)

// WrapInline puts the brief in front of the user's message.
func WrapInline(fromAgent, brief, message string) string {
	// A conversation about this very frame mustn't close it early.
	brief = strings.ReplaceAll(brief, inlineClose, "<"+zeroWidth+"/qterm-handoff>")
	// Twice: a match takes the space the next one would start with.
	for range 2 {
		brief = commandRE.ReplaceAllString(brief, "$1/"+zeroWidth+"$2")
	}
	return inlineOpen + "\nYou are continuing this conversation in place after a hand-off from " + fromAgent +
		". Use the conversation below as context and respond directly to the user's message that follows. Check files on disk before relying on it, and don't repeat the hand-off unless asked.\n\n" +
		brief + "\n" + inlineClose + "\n\n" + message
}

// StripInline is the message as the user wrote it.
func StripInline(text string) string {
	if !strings.Contains(text, inlineOpen) {
		return text
	}
	return strings.TrimLeft(inlineRE.ReplaceAllString(text, ""), " \t\r\n")
}

// InlineFrom is the agent an inline hand-off came from, by the name it was
// given there; "" when the message carries none.
func InlineFrom(text string) string {
	if !strings.HasPrefix(text, inlineOpen) {
		return ""
	}
	if m := inlineFromRE.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	return ""
}

// ItemsFromInline reads a conversation back out of the hand-off at the start
// of a message: what there is to show when the earlier agent's own record is
// gone. Nil when the message carries none.
func ItemsFromInline(text string) []Item {
	if !strings.HasPrefix(text, inlineOpen) {
		return nil
	}
	end := strings.Index(text, inlineClose)
	// Past the line telling the agent what the frame is.
	start := strings.Index(text, "\n\n")
	if end < 0 || start < 0 || start > end {
		return nil
	}
	brief := strings.ReplaceAll(text[start:end], "/"+zeroWidth, "/")
	brief = strings.TrimSpace(gapRE.ReplaceAllString(brief, ""))

	var items []Item
	add := func(kind, body string) {
		if body = strings.TrimSpace(body); body != "" {
			items = append(items, Item{Kind: kind, Text: body})
		}
	}
	heads := sectionRE.FindAllStringSubmatchIndex(brief, -1)
	lead := brief
	if len(heads) > 0 {
		lead = brief[:heads[0][0]]
	}
	// The note to the agent isn't part of what was said; a brief the user
	// wrote themselves has no such note.
	if !strings.HasPrefix(lead, "# Hand-off:") {
		add("assistant", lead)
	}
	for i, head := range heads {
		to := len(brief)
		if i+1 < len(heads) {
			to = heads[i+1][0]
		}
		body := brief[head[1]:to]
		if brief[head[2]:head[3]] == "Agent" {
			add("assistant", body)
			continue
		}
		// Tool calls have no heading of their own: a list right after a
		// user's message is the agent's.
		if at := toolListRE.FindStringIndex(body); at != nil {
			add("user", body[:at[0]])
			add("assistant", body[at[0]:])
		} else {
			add("user", body)
		}
	}
	return items
}
