// Package activity is the one place that answers what a session's agent is
// doing: whether it is up, mid-turn, stopped on a question, or has work
// running in the background.
//
// The answer comes from three sources: the events an agent's hooks report,
// the chat engine (which knows first-hand for a session in the chat view) and
// whether the session's terminal is up. Which of them to believe depends on
// where the session runs. That choice is made here, so callers ask a question
// (State, Snapshot, AnyAtWork, Unfinished) or Subscribe, instead of working
// it out again.
package activity

import "time"

// Kind is a moment in an agent's life, whichever agent reports it.
type Kind string

const (
	// SessionStart: the agent is up. Also sent as a compaction ends.
	SessionStart Kind = "session_start"
	// SessionEnd: the agent is gone, and what it left running with it.
	SessionEnd Kind = "session_end"
	// Prompt: a turn began.
	Prompt Kind = "prompt"
	// Step: the turn moved on (another model call, an edit), with no more to
	// say about it.
	Step Kind = "step"
	// ToolStart and ToolEnd are one tool call, paired on Event.ToolID. The end
	// covers a call that failed or was refused: either way it is over.
	ToolStart Kind = "tool_start"
	ToolEnd   Kind = "tool_end"
	// ToolsEnd: every call the agent made at once is over, whatever order their
	// own ends came in.
	ToolsEnd Kind = "tools_end"
	// AgentStart and AgentEnd are a sub-agent's, paired on Event.AgentID.
	AgentStart Kind = "agent_start"
	AgentEnd   Kind = "agent_end"
	// CompactStart and CompactEnd bracket a compaction.
	CompactStart Kind = "compact_start"
	CompactEnd   Kind = "compact_end"
	// Blocked: the agent stopped on something only the user can answer.
	Blocked Kind = "blocked"
	// Answered: what blocked it was settled.
	Answered Kind = "answered"
	// TurnEnd: the turn finished.
	TurnEnd Kind = "turn_end"
	// TurnReminder: a notice that a turn ended a while ago. It says nothing
	// new about a session that is blocked or still has work running.
	TurnReminder Kind = "turn_reminder"
	// TurnFailed: the turn died on an error and won't resume by itself.
	TurnFailed Kind = "turn_failed"
	// Interrupted: the turn was stopped, not finished.
	Interrupted Kind = "interrupted"
	// Attention: something in the terminal asked for the user (a terminal
	// notification, notify_user), without the agent being blocked.
	Attention Kind = "attention"
)

// Tasks is what an agent says it has left running.
type Tasks struct {
	Total  int
	Agents int
	Shells int
}

// Event is one report about a session's agent.
type Event struct {
	Kind Kind
	// At is when it happened; zero means now.
	At time.Time
	// Doing is the status word for work under way ("searching", "editing").
	Doing Status
	Tool  string
	// ToolID and AgentID pair starts with ends. Events of an agent working
	// for the main one carry its AgentID too.
	ToolID  string
	AgentID string
	// BackgroundShell marks a tool call that starts a command which outlives
	// the turn.
	BackgroundShell bool
	// Tasks is what is left running at a turn's end; nil when the agent
	// doesn't say, which is not the same as nothing.
	Tasks *Tasks
	// Quiet marks a turn whose end is not news: it never reads as unread.
	Quiet bool
	// Notice is what to tell the user about a block or an attention mark.
	Notice string
	// Ask is why it is blocked, for one that says no more than that.
	Ask Ask
}

// IsWork reports whether the event is the conversation moving: a prompt, the
// agent working, asking or finishing. Opening, closing or being reminded of a
// session isn't, so none of those move its last-active time.
func (e Event) IsWork() bool {
	switch e.Kind {
	case SessionStart, SessionEnd, TurnReminder, Attention, "":
		return false
	}
	return true
}

// EventFor reads a bare status word as an event, for reporters that know
// nothing finer.
func EventFor(s Status) Event {
	switch s {
	case StatusNone, "":
		return Event{Kind: SessionEnd}
	case StatusIdle:
		return Event{Kind: TurnReminder}
	case StatusActionRequired:
		return Event{Kind: Blocked}
	case StatusTaskComplete:
		return Event{Kind: TurnEnd}
	}
	return Event{Kind: Step, Doing: s}
}
