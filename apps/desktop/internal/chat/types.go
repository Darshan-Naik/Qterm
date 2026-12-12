// Package chat is the native chat view runtime for agent sessions.
//
// Timeline state lives here (not in React) so it survives tab switches. The
// frontend subscribes via Wails EventsEmit. Sending a prompt goes through
// agentcli launch/resume and the session's PTY (or a future headless adapter).
package chat

// PlanStep is one row in a plan card.
type PlanStep struct {
	ID      string `json:"id"`
	Content string `json:"content"`
	Status  string `json:"status,omitempty"` // pending | in_progress | completed | cancelled
}

// RecoveryAction is one button on a recovery card.
type RecoveryAction struct {
	ID    string `json:"id"` // retry | continue | rewind | dismiss
	Label string `json:"label"`
}

// FormField is one field on a confirmation / ask-before-change card.
type FormField struct {
	ID       string   `json:"id"`
	Label    string   `json:"label"`
	Value    string   `json:"value,omitempty"`
	Options  []string `json:"options,omitempty"`
	Required bool     `json:"required,omitempty"`
}

// Item is one timeline entry. Id is stable while streaming updates replace it.
type Item struct {
	Kind       string            `json:"kind"` // user | assistant | thinking | tool | plan | permission | notice | error | shell | mermaid | recovery | form | nextstep
	ID         string            `json:"id"`
	Text       string            `json:"text,omitempty"`
	Name       string            `json:"name,omitempty"`
	Summary    string            `json:"summary,omitempty"`
	Status     string            `json:"status,omitempty"` // running | done | error | pending | approved | denied
	Result     string            `json:"result,omitempty"`
	Language   string            `json:"language,omitempty"` // shell | mermaid | …
	Code       string            `json:"code,omitempty"`
	ImageCount int               `json:"imageCount,omitempty"`
	Answers    map[string]string `json:"answers,omitempty"`
	DurationMs int64             `json:"durationMs,omitempty"`
	Steps      []PlanStep        `json:"steps,omitempty"`
	Actions    []RecoveryAction  `json:"actions,omitempty"`
	Fields     []FormField       `json:"fields,omitempty"`
	Streaming  bool              `json:"streaming,omitempty"`
}

// State is the snapshot sent to the frontend.
type State struct {
	SessionID      string `json:"sessionId"`
	Items          []Item `json:"items"`
	Working        bool   `json:"working"`
	PermissionMode string `json:"permissionMode,omitempty"`
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	Suggestion     string `json:"suggestion,omitempty"`
	Error          string `json:"error,omitempty"`
	CanRetry       bool   `json:"canRetry,omitempty"`
	Activity       string `json:"activity,omitempty"` // thinking | tool_use | editing | …
	ContextUsed    int    `json:"contextUsed,omitempty"`
	ContextMax     int    `json:"contextMax,omitempty"`
	NextStep       string `json:"nextStep,omitempty"`
}

// Event is a coalesced push to the UI.
type Event struct {
	Type      string `json:"type"` // state | item | working | error | cleared | side-item | side-working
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

// ModelOption is one entry in the chat model picker.
type ModelOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// PermissionModeOption is one entry in the permission mode picker.
type PermissionModeOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Hint  string `json:"hint,omitempty"`
}

// DefaultPermissionModes returns the calm mode list for the chat toolbar.
func DefaultPermissionModes() []PermissionModeOption {
	return []PermissionModeOption{
		{ID: ModeAsk, Label: "Ask first", Hint: "Asks before editing files or running commands"},
		{ID: ModeAcceptEdits, Label: "Auto-edit", Hint: "Edits files without asking; still asks before commands and background work"},
		{ID: ModeAuto, Label: "Auto", Hint: "The agent's own safety check decides each action and asks only when unsure"},
		{ID: ModeFullAccess, Label: "Full access", Hint: "Never asks: edits, commands, and background work all run unprompted"},
		{ID: ModePlan, Label: "Plan only", Hint: "Reads and plans; changes nothing"},
	}
}

// DefaultModels returns a short first-pass model list (CLI tokens, calm labels).
func DefaultModels() []ModelOption {
	return []ModelOption{
		{ID: "", Label: "Default"},
		{ID: "sonnet", Label: "Sonnet"},
		{ID: "opus", Label: "Opus"},
		{ID: "haiku", Label: "Haiku"},
	}
}

// NormalizePermissionMode maps UI / legacy values onto a known mode.
func NormalizePermissionMode(mode string) string {
	switch mode {
	case ModeAsk, "default", "default_ask", "":
		return ModeAsk
	case ModeAcceptEdits, "acceptEdits", "accept_edits":
		return ModeAcceptEdits
	case ModePlan:
		return ModePlan
	case ModeAuto, "dontAsk", "dont_ask":
		return ModeAuto
	case ModeFullAccess, "bypassPermissions", "bypass_permissions":
		return ModeFullAccess
	default:
		return ModeAsk
	}
}
