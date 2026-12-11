// Package managed resolves who owns a session and what the user may do to it.
//
// A bot's worker, or a task team member that is not the lead, is managed: its
// lifecycle belongs to the owner. Enforcement lives here (and in App call
// sites that consult it), not only in the UI.
package managed

// LeadRoleName is the task-member role that is not managed (the user talks to it).
const LeadRoleName = "lead"

// Refusal is returned when a user action targets a managed session.
const Refusal = "This session is managed by its lead or bot."

// Manager describes who runs a session the user may only watch (or message).
type Manager struct {
	Kind           string `json:"kind"` // "bot" | "task"
	OwnerSessionID string `json:"ownerSessionId,omitempty"`
	OwnerName      string `json:"ownerName"`
	// ReadOnly: bot workers and dismissed task members. Live task members may
	// still be messaged or stopped, but not closed, renamed, or re-homed.
	ReadOnly bool `json:"readOnly"`
}

// Bot is the slice of bot state managed needs.
type Bot struct {
	ID        string
	Name      string
	SessionID string
}

// BotJob links a worker session to its owning bot.
type BotJob struct {
	BotID     string
	SessionID string
}

// Task is the slice of task state managed needs (filled by a later tasks PR).
type Task struct {
	ID            string
	Title         string
	LeadSessionID string
}

// TaskMember links a session to a task team.
type TaskMember struct {
	TaskID    string
	SessionID string
	Role      string
	State     string // "active" | "dismissed" | …
}

// State is the snapshot managed resolution reads.
type State struct {
	Bots        []Bot
	BotJobs     []BotJob
	Tasks       []Task
	TaskMembers []TaskMember
}

// Of returns who manages sessionID, or nil when the user owns it.
func Of(state State, sessionID string) *Manager {
	if sessionID == "" {
		return nil
	}
	for _, member := range state.TaskMembers {
		if member.SessionID != sessionID || member.Role == LeadRoleName {
			continue
		}
		for _, task := range state.Tasks {
			if task.ID != member.TaskID {
				continue
			}
			return &Manager{
				Kind:           "task",
				OwnerSessionID: task.LeadSessionID,
				OwnerName:      task.Title + " · lead",
				ReadOnly:       member.State == "dismissed",
			}
		}
	}
	for _, job := range state.BotJobs {
		if job.SessionID != sessionID {
			continue
		}
		for _, bot := range state.Bots {
			if bot.ID != job.BotID {
				continue
			}
			return &Manager{
				Kind:           "bot",
				OwnerSessionID: bot.SessionID,
				OwnerName:      bot.Name,
				ReadOnly:       true,
			}
		}
	}
	return nil
}

// IsManaged reports whether sessionID has an owner other than the user.
func IsManaged(state State, sessionID string) bool {
	return Of(state, sessionID) != nil
}

// IsReadOnly reports whether the user may only read the session.
func IsReadOnly(state State, sessionID string) bool {
	m := Of(state, sessionID)
	return m != nil && m.ReadOnly
}

// IsBotSession reports whether sessionID is a bot's own conversation
// (not managed, but not the user's to remove or re-home either).
func IsBotSession(state State, sessionID string) bool {
	for _, bot := range state.Bots {
		if bot.SessionID == sessionID {
			return true
		}
	}
	return false
}

// ViewLocked reports whether the session must stay in chat view
// (team members, bot sessions, and bot workers).
func ViewLocked(state State, sessionID string) bool {
	if Of(state, sessionID) != nil {
		return true
	}
	for _, bot := range state.Bots {
		if bot.SessionID == sessionID {
			return true
		}
	}
	for _, member := range state.TaskMembers {
		if member.SessionID == sessionID {
			return true
		}
	}
	return false
}
