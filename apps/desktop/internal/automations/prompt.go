package automations

import (
	"fmt"
	"strings"
)

// FormatScheduledPrompt wraps a prompt so scheduled runs are recognizable.
func FormatScheduledPrompt(name, prompt, notify string) string {
	label := strings.TrimSpace(strings.Map(func(r rune) rune {
		if r == ']' || r == '\n' {
			return ' '
		}
		return r
	}, name))
	if label == "" {
		label = "Automation"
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
