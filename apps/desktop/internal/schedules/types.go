package schedules

import "time"

// Timing is when a schedule runs.
type Timing struct {
	Kind         string `json:"kind"` // interval | cron | once
	EveryMinutes int    `json:"everyMinutes,omitempty"`
	Expr         string `json:"expr,omitempty"`
	// At is the one moment a once timing names (unix ms); after it, it is over.
	At int64 `json:"at,omitempty"`
}

const (
	KindInterval = "interval"
	KindCron     = "cron"
	KindOnce     = "once"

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
	ID           string `json:"id"`
	ScheduledFor int64  `json:"scheduledFor"`
	StartedAt    int64  `json:"startedAt"`
	EndedAt      int64  `json:"endedAt,omitempty"`
	Status       string `json:"status"`
	Trigger      string `json:"trigger"`
	SessionID    string `json:"sessionId,omitempty"`
	Summary      string `json:"summary,omitempty"`
	Error        string `json:"error,omitempty"`
}

// ChatChoices are the model, effort and mode a run's chat uses, for that run
// only. Empty fields leave the session's own.
type ChatChoices struct {
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	PermissionMode string `json:"permissionMode,omitempty"`
}

// IsZero reports whether nothing is chosen.
func (c *ChatChoices) IsZero() bool {
	return c == nil || (c.Model == "" && c.Effort == "" && c.PermissionMode == "")
}

// Schedule is a prompt the app sends at set times.
type Schedule struct {
	ID          string       `json:"id"`
	ProjectID   string       `json:"projectId"`
	Name        string       `json:"name"`
	Prompt      string       `json:"prompt"`
	Timing      Timing       `json:"timing"`
	AdapterID   string       `json:"adapterId,omitempty"`
	SessionMode string       `json:"sessionMode"`
	SessionID   string       `json:"sessionId,omitempty"`
	Notify      string       `json:"notify"`
	Enabled     bool         `json:"enabled"`
	NextRunAt   int64        `json:"nextRunAt"`
	LastRunAt   int64        `json:"lastRunAt,omitempty"`
	ExpiresAt   *int64       `json:"expiresAt"`
	CreatedAt   int64        `json:"createdAt"`
	CreatedBy   string       `json:"createdBy,omitempty"`
	Runs        []Run        `json:"runs"`
	RunCount    int          `json:"runCount,omitempty"`
	Chat        *ChatChoices `json:"chat,omitempty"`
	// ArchivedAt keeps it off the live list, paused (0 = not archived).
	ArchivedAt int64 `json:"archivedAt,omitempty"`
	// RunsWith is filled in for whoever shows it, never kept.
	RunsWith *Execution `json:"runsWith,omitempty"`
}

// over reports a one-off whose time has been.
func (s *Schedule) over() bool {
	return s.Timing.Kind == KindOnce && !s.Enabled && s.NextRunAt <= time.Now().UnixMilli()
}

// Input is create payload from UI or control tools.
type Input struct {
	ProjectID   string       `json:"projectId"`
	Name        string       `json:"name"`
	Prompt      string       `json:"prompt"`
	Timing      Timing       `json:"timing"`
	AdapterID   string       `json:"adapterId,omitempty"`
	SessionMode string       `json:"sessionMode"`
	SessionID   string       `json:"sessionId,omitempty"`
	Notify      string       `json:"notify"`
	ExpiresAt   *int64       `json:"expiresAt"`
	Enabled     *bool        `json:"enabled,omitempty"`
	Chat        *ChatChoices `json:"chat,omitempty"`
}

// Patch is a partial update.
type Patch struct {
	Name         *string      `json:"name,omitempty"`
	Prompt       *string      `json:"prompt,omitempty"`
	Timing       *Timing      `json:"timing,omitempty"`
	AdapterID    *string      `json:"adapterId,omitempty"`
	SessionMode  *string      `json:"sessionMode,omitempty"`
	SessionID    *string      `json:"sessionId,omitempty"`
	Notify       *string      `json:"notify,omitempty"`
	ExpiresAt    **int64      `json:"-"` // unused; use ExpiresAtSet
	ExpiresAtVal *int64       `json:"expiresAt"`
	ExpiresAtSet bool         `json:"expiresAtSet,omitempty"`
	Enabled      *bool        `json:"enabled,omitempty"`
	Chat         *ChatChoices `json:"chat,omitempty"`
	// Archived archives (true, which also pauses it) or restores (false).
	Archived *bool `json:"archived,omitempty"`
}

// TimingPreview is next-run arithmetic from the scheduler.
type TimingPreview struct {
	OK        bool   `json:"ok"`
	NextRunAt int64  `json:"nextRunAt,omitempty"`
	Error     string `json:"error,omitempty"`
}
