// Package prompttext reads what a message box writes beyond plain words: tags
// for things in the app, pull requests by their address, and comments left on
// a diff. The formats are the frontend's (features/prompt/references.ts and
// features/review/noteText.ts); an agent is told of them in chat/view_guide.go.
package prompttext

import (
	"fmt"
	"regexp"
	"strings"
)

var (
	// "@session:<name>:<id>", "@project:…" and "@agent:<name>:<agent>/<model>".
	referenceRE = regexp.MustCompile(`(^|[\s(\[{"'])@(?:(?:session|project):([^\s:@]+):[A-Za-z0-9_-]+|agent:([^\s:@]+):[A-Za-z0-9_-]+(?:/(?:[^\s,;!?)\[\]]|\[[^\]\s]*\])*(?:[A-Za-z0-9]|\[[^\]\s]*\]))?)`)
	// The character after the number is kept: "/pull/12/files" is another page.
	pullRequestRE = regexp.MustCompile(`(^|[\s(\[{"'])https?://[^\s/]+/[\w.-]+/[\w.-]+/pull/(\d+)($|[^\w/?#])`)
	notesMarkerRE = regexp.MustCompile(`(?:^|\n)\[Review comments · \d+\]\n`)
	noteRE        = regexp.MustCompile(`(?m)^\d+\. .+?:\d+(?:-\d+)?(?: \(before changes\))?(?:, in [^:\n]+)?: (.*)$`)
	noteMentionRE = regexp.MustCompile(`\[comment \d+\]`)
)

const notesClosing = "(Address each comment. If you disagree with one, leave that code alone and say why.)"

// Readable is a message as a person would say it: without the ids in its tags
// or the comments that travelled with it. For a session's name or a preview.
func Readable(text string) string {
	message, notes := splitNotes(text)
	if len(notes) > 0 {
		message = noteMentionRE.ReplaceAllString(message, "")
	}
	if strings.Contains(message, "@") {
		message = referenceRE.ReplaceAllString(message, "$1@$2$3")
	}
	if strings.Contains(message, "/pull/") {
		message = pullRequestRE.ReplaceAllString(message, "$1#$2$3")
	}
	message = strings.TrimSpace(message)
	switch {
	case message != "" || len(notes) == 0:
		return message
	case len(notes) == 1:
		return "Review comment: " + notes[0]
	default:
		return fmt.Sprintf("%d review comments", len(notes))
	}
}

// splitNotes takes the comments off a message: what was typed, and the first
// line of each.
func splitNotes(text string) (message string, notes []string) {
	at := notesMarkerRE.FindStringIndex(text)
	if at == nil {
		return text, nil
	}
	block := strings.TrimRight(text[at[1]:], " \n\t")
	if !strings.HasSuffix(block, notesClosing) {
		return text, nil
	}
	for _, m := range noteRE.FindAllStringSubmatch(block, -1) {
		notes = append(notes, m[1])
	}
	if len(notes) == 0 {
		return text, nil
	}
	return text[:at[0]], notes
}
