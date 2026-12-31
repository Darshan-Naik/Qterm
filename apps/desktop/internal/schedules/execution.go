package schedules

// Target is the part of a schedule that decides what its runs run with. A form
// asks with what it holds so far.
type Target struct {
	AdapterID   string       `json:"adapterId,omitempty"`
	SessionMode string       `json:"sessionMode,omitempty"`
	SessionID   string       `json:"sessionId,omitempty"`
	Chat        *ChatChoices `json:"chat,omitempty"`
}

// Execution is what the next run will really run with. The app works it out the
// way it starts a run, so whatever shows a schedule says what will happen.
type Execution struct {
	AdapterID string `json:"adapterId"`
	AgentName string `json:"agentName"`
	// Chat: runs answer in a chat, where the permission modes apply.
	Chat bool `json:"chat"`
	// PermissionMode is the mode in force, "" in a terminal.
	PermissionMode string `json:"permissionMode,omitempty"`
	// Model is "" for the agent's default.
	Model      string `json:"model,omitempty"`
	ModelLabel string `json:"modelLabel,omitempty"`
	Effort     string `json:"effort,omitempty"`
}

// Target is the schedule's own.
func (s *Schedule) Target() Target {
	return Target{AdapterID: s.AdapterID, SessionMode: s.SessionMode, SessionID: s.SessionID, Chat: s.Chat}
}
