package automations

import "time"

// Schedule is when an automation runs.
type Schedule struct {
	Kind         string `json:"kind"` // interval | cron
	EveryMinutes int    `json:"everyMinutes,omitempty"`
	Expr         string `json:"expr,omitempty"`
}

const (
	SessionSame  = "same"
	SessionFresh = "fresh"

	NotifyAlways  = "always"
	NotifyOnAlert = "on-alert"
	NotifyNever   = "never"

	StatusRunning     = "running"
	StatusCompleted   = "completed"
	StatusWaiting     = "waiting"
	StatusSkippedBusy = "skipped-busy"
	StatusMissed      = "missed"
	StatusFailed      = "failed"
	StatusCancelled   = "cancelled"

	TriggerScheduled = "scheduled"
	TriggerManual    = "manual"

	MaxRuns            = 30
	MinIntervalMinutes = 1
	MaxIntervalMinutes = 365 * 24 * 60
	DefaultExpiryDays  = 7
)

// MaxRunWait is how long a run may wait for the agent's reply.
const MaxRunWait = 6 * time.Hour

// Run is one past execution.
type Run struct {
	ID          string `json:"id"`
	ScheduledFor int64 `json:"scheduledFor"`
	StartedAt   int64  `json:"startedAt"`
	EndedAt     int64  `json:"endedAt,omitempty"`
	Status      string `json:"status"`
	Trigger     string `json:"trigger"`
	SessionID   string `json:"sessionId,omitempty"`
	Summary     string `json:"summary,omitempty"`
	Error       string `json:"error,omitempty"`
}

// Automation is a prompt the app sends on a schedule.
type Automation struct {
	ID          string   `json:"id"`
	ProjectID   string   `json:"projectId"`
	Name        string   `json:"name"`
	Prompt      string   `json:"prompt"`
	Schedule    Schedule `json:"schedule"`
	AdapterID   string   `json:"adapterId,omitempty"`
	SessionMode string   `json:"sessionMode"`
	SessionID   string   `json:"sessionId,omitempty"`
	Notify      string   `json:"notify"`
	Enabled     bool     `json:"enabled"`
	NextRunAt   int64    `json:"nextRunAt"`
	LastRunAt   int64    `json:"lastRunAt,omitempty"`
	ExpiresAt   *int64   `json:"expiresAt"`
	CreatedAt   int64    `json:"createdAt"`
	CreatedBy   string   `json:"createdBy,omitempty"`
	Runs        []Run    `json:"runs"`
	RunCount    int      `json:"runCount,omitempty"`
}

// Input is create payload from UI or control tools.
type Input struct {
	ProjectID   string   `json:"projectId"`
	Name        string   `json:"name"`
	Prompt      string   `json:"prompt"`
	Schedule    Schedule `json:"schedule"`
	AdapterID   string   `json:"adapterId,omitempty"`
	SessionMode string   `json:"sessionMode"`
	SessionID   string   `json:"sessionId,omitempty"`
	Notify      string   `json:"notify"`
	ExpiresAt   *int64   `json:"expiresAt"`
	Enabled     *bool    `json:"enabled,omitempty"`
}

// Patch is a partial update.
type Patch struct {
	Name        *string   `json:"name,omitempty"`
	Prompt      *string   `json:"prompt,omitempty"`
	Schedule    *Schedule `json:"schedule,omitempty"`
	AdapterID   *string   `json:"adapterId,omitempty"`
	SessionMode *string   `json:"sessionMode,omitempty"`
	SessionID   *string   `json:"sessionId,omitempty"`
	Notify      *string   `json:"notify,omitempty"`
	ExpiresAt   **int64   `json:"-"` // unused; use ExpiresAtSet
	ExpiresAtVal *int64   `json:"expiresAt"`
	ExpiresAtSet bool     `json:"expiresAtSet,omitempty"`
	Enabled     *bool     `json:"enabled,omitempty"`
}

// SchedulePreview is next-run arithmetic from the scheduler.
type SchedulePreview struct {
	OK        bool   `json:"ok"`
	NextRunAt int64  `json:"nextRunAt,omitempty"`
	Error     string `json:"error,omitempty"`
}
