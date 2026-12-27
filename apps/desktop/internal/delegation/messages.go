// Package delegation is what passes between a session and the agent it hands a
// piece of work to: the task as it reaches that agent, and what comes back.
// Both arrive as messages nobody typed, so they carry a marker line for the chat
// to tell them apart by (features/chat/taskMessages.ts reads them; keep the two
// in step).
package delegation

import (
	"fmt"
	"regexp"
	"strings"
)

// Where a task stands (config.DelegatedTask.Status).
const (
	Working = "working"
	Done    = "done"
	Failed  = "failed"
	Stopped = "stopped"
	// HeldUp is only reported, never a status: something stopped it that it gets
	// past on its own, in time.
	HeldUp = "held up"
)

const (
	taskClosing   = "(From another agent session, not the user. Do the whole task yourself, then stop: your last message is what it gets back, so make it the full result.)"
	reportClosing = "(From the app, about work you delegated. Not the user.)"
)

// A name can hold anything; a bracket, a dot or a newline would end the marker.
var breaksMarker = regexp.MustCompile(`[\]\n·]+`)

var markerRE = regexp.MustCompile(`^\[(?:Task from session|Delegated task (?:done|failed|stopped|held up)) · .+ · id \S+\]\n`)

// IsMessage: a task or a report, which reach a chat as messages nobody typed.
func IsMessage(text string) bool { return markerRE.MatchString(text) }

func inMarker(text string) string {
	return strings.Join(strings.Fields(breaksMarker.ReplaceAllString(text, " ")), " ")
}

// FormatTask is a task as it reaches the agent it was given to.
func FormatTask(fromName, fromSessionID, task string) string {
	return fmt.Sprintf("[Task from session · %s · id %s]\n\n%s\n\n%s",
		inMarker(fromName), fromSessionID, strings.TrimSpace(task), taskClosing)
}

// FormatReport tells whoever gave a task what came of it.
func FormatReport(what, title, sessionID, body string) string {
	if body = strings.TrimSpace(body); body == "" {
		body = "(no details)"
	}
	return fmt.Sprintf("[Delegated task %s · %s · id %s]\n\n%s\n\n%s", what, inMarker(title), sessionID, body, reportClosing)
}
