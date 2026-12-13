// Package bots holds standing agents and the worker jobs they dispatch.
package bots

import "time"

// Mood values a bot can wear on its face for a while.
const (
	MoodHappy       = "happy"
	MoodExcited     = "excited"
	MoodCelebrating = "celebrating"
	MoodProud       = "proud"
	MoodCurious     = "curious"
	MoodFocused     = "focused"
	MoodCool        = "cool"
	MoodSad         = "sad"
	MoodSleepy      = "sleepy"
)

const (
	JobQueued    = "queued"
	JobRunning   = "running"
	JobNeedsYou  = "needs-you"
	JobDone      = "done"
	JobFailed    = "failed"
	JobCancelled = "cancelled"
)

// Bot is a standing agent with a role, belonging to no project.
type Bot struct {
	ID                 string     `json:"id"`
	Name               string     `json:"name"`
	Purpose            string     `json:"purpose"`
	Soul               string     `json:"soul"`
	AdapterID          string     `json:"adapterId"`
	Icon               string     `json:"icon,omitempty"`
	Color              string     `json:"color"`
	SessionID          string     `json:"sessionId"`
	ShowBubble         *bool      `json:"showBubble,omitempty"`
	WorktreeIDs        []string   `json:"worktreeIds,omitempty"`
	FollowedSessionIDs []string   `json:"followedSessionIds,omitempty"`
	LastPromptAt       int64      `json:"lastPromptAt,omitempty"`
	Expression         *Expression `json:"expression,omitempty"`
	CreatedAt          time.Time  `json:"createdAt"`
}

// Expression is a temporary face a bot puts on.
type Expression struct {
	Mood  string `json:"mood"`
	Until int64  `json:"until"`
}

// Job is one unit of work a bot dispatched to a worker session.
type Job struct {
	ID        string    `json:"id"`
	BotID     string    `json:"botId"`
	Title     string    `json:"title"`
	Brief     string    `json:"brief"`
	ProjectID string    `json:"projectId"`
	SessionID string    `json:"sessionId,omitempty"`
	Status    string    `json:"status"`
	Question  string    `json:"question,omitempty"`
	Result    string    `json:"result,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	StartedAt int64     `json:"startedAt,omitempty"`
	EndedAt   int64     `json:"endedAt,omitempty"`
}

// Input is what create/update accepts from the UI.
type Input struct {
	Name      string `json:"name"`
	Purpose   string `json:"purpose"`
	Soul      string `json:"soul"`
	AdapterID string `json:"adapterId,omitempty"`
	Icon      string `json:"icon,omitempty"`
	Color     string `json:"color,omitempty"`
	ShowBubble *bool `json:"showBubble,omitempty"`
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

// ValidMood reports whether mood is a known bot face.
func ValidMood(mood string) bool {
	switch mood {
	case MoodHappy, MoodExcited, MoodCelebrating, MoodProud,
		MoodCurious, MoodFocused, MoodCool, MoodSad, MoodSleepy:
		return true
	default:
		return false
	}
}
