// Package chat is the native chat view runtime for agent sessions.
//
// Timeline state lives here (not in React) so it survives tab switches. The
// frontend subscribes via Wails EventsEmit. Sending a prompt goes through
// agentcli launch/resume and the session's PTY (or a future headless adapter).
package chat

// Item is one timeline entry. Id is stable while streaming updates replace it.
type Item struct {
	Kind       string            `json:"kind"` // user | assistant | thinking | tool | notice | error
	ID         string            `json:"id"`
	Text       string            `json:"text,omitempty"`
	Name       string            `json:"name,omitempty"`
	Summary    string            `json:"summary,omitempty"`
	Status     string            `json:"status,omitempty"` // running | done | error
	Result     string            `json:"result,omitempty"`
	ImageCount int               `json:"imageCount,omitempty"`
	Answers    map[string]string `json:"answers,omitempty"`
	DurationMs int64             `json:"durationMs,omitempty"`
}

// State is the snapshot sent to the frontend.
type State struct {
	SessionID     string `json:"sessionId"`
	Items         []Item `json:"items"`
	Working       bool   `json:"working"`
	PermissionMode string `json:"permissionMode,omitempty"`
	Model         string `json:"model,omitempty"`
	Suggestion    string `json:"suggestion,omitempty"`
	Error         string `json:"error,omitempty"`
}

// Event is a coalesced push to the UI.
type Event struct {
	Type      string `json:"type"` // state | item | working | error | cleared
	SessionID string `json:"sessionId"`
	State     *State `json:"state,omitempty"`
	Item      *Item  `json:"item,omitempty"`
	Working   *bool  `json:"working,omitempty"`
	Error     string `json:"error,omitempty"`
}

// Permission modes (agent-agnostic labels).
const (
	ModeAsk         = "ask"
	ModeAcceptEdits = "accept-edits"
	ModeAuto        = "auto"
	ModePlan        = "plan"
	ModeFullAccess  = "full-access"
)
