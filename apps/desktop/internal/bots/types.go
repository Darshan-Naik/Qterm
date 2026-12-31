// Package bots holds standing agents and the worker jobs they dispatch.
package bots

import "strings"

const (
	JobQueued    = "queued"
	JobRunning   = "running"
	JobNeedsYou  = "needs-you"
	JobDone      = "done"
	JobFailed    = "failed"
	JobCancelled = "cancelled"
)

// Input is what create/update accepts from the UI.
type Input struct {
	Name       string `json:"name"`
	Purpose    string `json:"purpose"`
	Soul       string `json:"soul"`
	KeepSoul   bool   `json:"keepSoul,omitempty"`
	AdapterID  string `json:"adapterId,omitempty"`
	Icon       string `json:"icon,omitempty"`
	Color      string `json:"color,omitempty"`
	ShowBubble *bool  `json:"showBubble,omitempty"`
}

// LiveJob reports whether the job is still in flight.
func LiveJob(status string) bool {
	switch status {
	case JobQueued, JobRunning, JobNeedsYou:
		return true
	default:
		return false
	}
}

// WaitingOnUser reports whether a job is stopped on something only the user
// can settle: an approval. A question its worker asked goes to the bot, which
// answers it or asks the user in its own words.
func WaitingOnUser(status, question string) bool {
	return status == JobNeedsYou && strings.TrimSpace(question) == ""
}
