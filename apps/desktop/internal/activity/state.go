package activity

// Status is one word for what a session shows, the loudest thing first.
type Status string

const (
	StatusNone       Status = "none" // no agent
	StatusIdle       Status = "idle"
	StatusThinking   Status = "thinking"
	StatusSearching  Status = "searching"
	StatusToolUse    Status = "tool_use"
	StatusEditing    Status = "editing"
	StatusRunning    Status = "running"
	StatusConnecting Status = "connecting"
	StatusCompacting Status = "compacting"
	// StatusBackground: helpers or commands are still going.
	StatusBackground Status = "background"
	// StatusActionRequired: it needs the user.
	StatusActionRequired Status = "action_required"
	// StatusTaskComplete: a turn ended that the user hasn't looked at.
	StatusTaskComplete Status = "task_complete"
)

// Bucket is Status with the detail dropped: what a list of sessions groups by.
type Bucket string

const (
	BucketIdle    Bucket = "idle"
	BucketWaiting Bucket = "waiting"
	BucketRunning Bucket = "running"
	BucketDone    Bucket = "done"
)

// State is what one session's agent is doing right now.
type State struct {
	SessionID string `json:"sessionId"`
	Status    Status `json:"status"`
	// Alive: the session's terminal, or its chat's agent, is up.
	Alive bool `json:"alive"`
	// AgentUp: an agent is running there, not just a shell.
	AgentUp bool `json:"agentUp"`
	// Working: mid-turn, and not stopped on the user.
	Working bool `json:"working"`
	// Blocked: the agent is stopped on a question only the user can answer.
	Blocked bool `json:"blocked"`
	// Flagged: something in the session asked for the user without the agent
	// being blocked.
	Flagged bool `json:"flagged"`
	// Unread: a turn ended that the user hasn't looked at.
	Unread bool `json:"unread"`
	// Failed: the last turn died on an error.
	Failed     bool   `json:"failed"`
	Compacting bool   `json:"compacting"`
	Tool       string `json:"tool,omitempty"`
	// Agents and Commands are what it has running in the background, which
	// goes on after a turn ends.
	Agents   int `json:"agents"`
	Commands int `json:"commands"`
	// Notice is what it asked, when it said.
	Notice string `json:"notice,omitempty"`
	// Ask is why it is blocked, when its hooks said.
	Ask Ask `json:"ask,omitempty"`
	// Since is when the session entered its bucket, in epoch ms.
	Since int64 `json:"since"`
	// LastEventAt is when its agent last reported anything, in epoch ms.
	LastEventAt int64 `json:"lastEventAt"`
}

// Busy: in a turn, stopped on a question or not.
func (s State) Busy() bool { return s.Working || s.Blocked }

// NeedsUser: nothing more happens there until the user comes.
func (s State) NeedsUser() bool { return s.Blocked || s.Flagged }

// Background: agents or commands are running, whether or not a turn is.
func (s State) Background() bool { return s.Agents > 0 || s.Commands > 0 }

// AtWork: something would be cut short if the machine slept now. A session
// stopped on the user has nothing moving, unless it left work running.
func (s State) AtWork() bool { return s.Working || s.Background() }

// Bucket groups the session with others that want the same from the user.
func (s State) Bucket() Bucket {
	switch s.Status {
	case StatusActionRequired:
		return BucketWaiting
	case StatusTaskComplete:
		return BucketDone
	case StatusNone, StatusIdle, "":
		return BucketIdle
	}
	return BucketRunning
}

// sameAs ignores the clock, which moves on every event.
func (s State) sameAs(o State) bool {
	s.LastEventAt, o.LastEventAt = 0, 0
	return s == o
}
