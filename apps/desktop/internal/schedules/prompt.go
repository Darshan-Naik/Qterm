package schedules

import (
	"fmt"
	"regexp"
	"strings"

	"qterm/internal/bots"
)

var scheduledMarkerRE = regexp.MustCompile(`^\[Scheduled run · .+\]\n`)

// IsScheduledPrompt reports whether a message was sent on a schedule rather
// than typed.
func IsScheduledPrompt(text string) bool { return scheduledMarkerRE.MatchString(text) }

// What a run is told besides its prompt.
var notifyNotes = map[string]string{
	NotifyOnAlert: "Nobody is watching this run. If nothing needs the user, reply in one line. If something does, call the notify_user tool with a one-line summary, then give the details as short bullet points.",
	NotifyNever:   "Nobody is watching this run and it must not notify the user. Keep the reply short.",
}

// To a bot, whose replies wait in its chat as unread: silence is an answer.
const botNote = "Nobody is watching this run. If there is nothing new for the user, or you only started jobs, reply with only \"" + bots.NothingToSay + "\", unless you were asked to say so."

var botNotifyNotes = map[string]string{
	NotifyAlways:  botNote,
	NotifyOnAlert: botNote + " If something can't wait, call the notify_user tool with it in one line, then reply.",
	NotifyNever:   botNote + " It must not notify the user.",
}

// FormatScheduledPrompt wraps a prompt so scheduled runs are recognizable.
func FormatScheduledPrompt(name, prompt, notify string, toBot bool) string {
	// A bracket or newline in the name would end the marker early.
	label := strings.TrimSpace(strings.Map(func(r rune) rune {
		if r == ']' || r == '\n' {
			return ' '
		}
		return r
	}, name))
	if label == "" {
		label = "Schedule"
	}
	notes := notifyNotes
	if toBot {
		notes = botNotifyNotes
	}
	out := fmt.Sprintf("[Scheduled run · %s]\n%s", label, strings.TrimSpace(prompt))
	if note := notes[notify]; note != "" {
		out += "\n\n(" + note + ")"
	}
	return out
}
