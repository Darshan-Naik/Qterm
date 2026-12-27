package schedules

import (
	"fmt"
	"regexp"
	"strings"
)

var scheduledMarkerRE = regexp.MustCompile(`^\[Scheduled run · .+\]\n`)

// IsScheduledPrompt reports whether a message was sent on a schedule rather
// than typed.
func IsScheduledPrompt(text string) bool { return scheduledMarkerRE.MatchString(text) }

// FormatScheduledPrompt wraps a prompt so scheduled runs are recognizable.
func FormatScheduledPrompt(name, prompt, notify string) string {
	label := strings.TrimSpace(strings.Map(func(r rune) rune {
		if r == ']' || r == '\n' {
			return ' '
		}
		return r
	}, name))
	if label == "" {
		label = "Schedule"
	}
	body := strings.TrimSpace(prompt)
	note := ""
	switch notify {
	case NotifyOnAlert:
		note = "\n\n(Nobody is watching this run. If nothing needs the user, reply in one line. If something does, call the notify_user tool with a one-line summary, then give the details as short bullet points.)"
	case NotifyNever:
		note = "\n\n(Nobody is watching this run and it must not notify the user. Keep the reply short.)"
	}
	return fmt.Sprintf("[Scheduled run · %s]\n%s%s", label, body, note)
}
