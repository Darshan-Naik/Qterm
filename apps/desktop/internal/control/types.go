// Package control is the agent control plane: a unix-domain socket agents use
// to drive the app (spawn sessions, send prompts, read hand-offs, …).
package control

// Request is one newline-delimited JSON invocation from an agent shim.
type Request struct {
	ID              string         `json:"id"`
	Tool            string         `json:"tool"`
	Args            map[string]any `json:"args"`
	CallerSessionID string         `json:"callerSessionId"`
}

// Response is one newline-delimited JSON reply.
type Response struct {
	ID     string `json:"id"`
	OK     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

// SessionStatus is the live projection an orchestrating agent needs.
type SessionStatus struct {
	Alive         bool   `json:"alive"`
	Working       bool   `json:"working"`
	AwaitingInput bool   `json:"awaitingInput"`
	Tool          string `json:"tool,omitempty"`
	Subagents     int    `json:"subagents"`
	Compacting    bool   `json:"compacting"`
	// BackgroundCommands go on running after a turn ends.
	BackgroundCommands int `json:"backgroundCommands,omitempty"`
	// Failed: the last turn died on an error.
	Failed bool `json:"failed,omitempty"`
	LastEventAt   int64  `json:"lastEventAt,omitempty"`
}

// SessionView is what list/spawn tools return about a session.
type SessionView struct {
	SessionID       string        `json:"sessionId"`
	Name            string        `json:"name"`
	Link            string        `json:"link,omitempty"`
	ProjectID       string        `json:"projectId"`
	ProjectName     string        `json:"projectName"`
	AdapterID       string        `json:"adapterId,omitempty"`
	ParentSessionID string        `json:"parentSessionId,omitempty"`
	CreatedBy       string        `json:"createdBy,omitempty"`
	Status          SessionStatus `json:"status"`
}

// Tool describes one control tool for __list__.
type Tool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

// Error is a message written for the agent (not a stack dump).
type Error struct {
	Msg string
}

func (e *Error) Error() string { return e.Msg }

// Fail returns a control Error.
func Fail(msg string) error { return &Error{Msg: msg} }

// SocketName is the file under the app data dir.
const SocketName = "agent-control.sock"

// EnvSocket is injected into PTYs so agent shims find the control channel.
const EnvSocket = "QTERM_CONTROL_SOCK"
