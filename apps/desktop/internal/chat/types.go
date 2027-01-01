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
	ID    string `json:"id"`
	Label string `json:"label"`
	// What it is for, in the asker's own words.
	Description string `json:"description,omitempty"`
	// The JSON type it takes ("boolean", "number", …). Empty is text.
	Type     string   `json:"type,omitempty"`
	Value    string   `json:"value,omitempty"`
	Options  []string `json:"options,omitempty"`
	Required bool     `json:"required,omitempty"`
}

// Item is one timeline entry. Id is stable while streaming updates replace it.
type Item struct {
	Kind       string `json:"kind"` // user | assistant | thinking | tool | task | report | plan | permission | notice | error | shell | mermaid | recovery | form | nextstep
	ID         string `json:"id"`
	Text       string `json:"text,omitempty"`
	Name       string `json:"name,omitempty"`
	Summary    string `json:"summary,omitempty"`
	Status     string `json:"status,omitempty"` // running | done | error | pending | approved | denied
	Result     string `json:"result,omitempty"`
	Language   string `json:"language,omitempty"` // shell | mermaid | …
	Code       string `json:"code,omitempty"`
	ImageCount int    `json:"imageCount,omitempty"`
	// User and assistant items: when it was said, epoch milliseconds. 0 where the
	// agent's record doesn't say.
	At int64 `json:"at,omitempty"`
	// User items: a small data URL per attached image that has one, and
	// the path of each one's full-size copy ("" where none was kept).
	Thumbnails []string          `json:"thumbnails,omitempty"`
	Images     []string          `json:"images,omitempty"`
	Answers    map[string]string `json:"answers,omitempty"`
	DurationMs int64             `json:"durationMs,omitempty"`
	Steps      []PlanStep        `json:"steps,omitempty"`
	Actions    []RecoveryAction  `json:"actions,omitempty"`
	Fields     []FormField       `json:"fields,omitempty"`
	Streaming  bool              `json:"streaming,omitempty"`
	// Tool calls: the raw input and, for edits, a unified diff.
	Input   any    `json:"input,omitempty"`
	Diff    string `json:"diff,omitempty"`
	AgentID string `json:"agentId,omitempty"` // sub-agent a tool call ran under
	// Tool calls: the user said no to it.
	Declined bool `json:"declined,omitempty"`
	// Notices: info | error, and the actions that fix the problem.
	Tone  string `json:"tone,omitempty"`
	Fixes []Fix  `json:"fixes,omitempty"`
	// Task items (Kind "task"): a background task that ended, and what it spent.
	TaskID   string     `json:"taskId,omitempty"`
	TaskKind string     `json:"taskKind,omitempty"` // agent | command | other
	Usage    *TaskUsage `json:"usage,omitempty"`
	// Tool calls that delegate to a sub-agent: its own one-line status
	// reports, newest last.
	Progress []string `json:"progress,omitempty"`
	// User items: the agent's own message id, for rewind and fork.
	UUID string `json:"uuid,omitempty"`
	// User items sent into a turn already running rather than starting one.
	// Pending until the agent has had a chance to read it (its next step).
	Steered bool `json:"steered,omitempty"`
	Pending bool `json:"pending,omitempty"`
	// User items the current agent can't go back to: it has no record of them
	// (another agent held that part), or only a summary.
	Earlier bool `json:"earlier,omitempty"`
	// Notices: the divider where the chat moved to another agent.
	Handoff *Handoff `json:"handoff,omitempty"`
	// Notices: the divider where the agent summarised everything above it.
	Summarised bool `json:"summarised,omitempty"`
	// Notices: the usage limit that stopped the turn, and when it resets.
	Limit *UsageLimit `json:"limit,omitempty"`
}

// Fix is one action offered on a notice or failed tool call.
type Fix struct {
	Kind    string `json:"kind"` // sign-in | reconnect | authenticate | logs | run | open | retry
	Server  string `json:"server,omitempty"`
	Label   string `json:"label,omitempty"`
	Command string `json:"command,omitempty"`
	URL     string `json:"url,omitempty"`
}

// BackgroundTask is work the agent left running between turns.
type BackgroundTask struct {
	ID          string     `json:"id"`
	Kind        string     `json:"kind"` // agent | command | other
	Description string     `json:"description"`
	AgentType   string     `json:"agentType,omitempty"`
	Usage       *TaskUsage `json:"usage,omitempty"`
	// StartedAt is when the app was first told of it, epoch milliseconds.
	StartedAt int64 `json:"startedAt,omitempty"`
}

// TaskUsage is what a background task has spent so far.
type TaskUsage struct {
	Tokens     int   `json:"tokens"`
	ToolUses   int   `json:"toolUses"`
	DurationMs int64 `json:"durationMs"`
}

// TaskLog is what a background task has done so far, for the pane that
// opens when one is clicked: a sub-agent's own timeline (Kind "agent"), the
// tail of a command's output ("command"), or nothing readable yet
// ("unavailable").
type TaskLog struct {
	Kind      string     `json:"kind"`
	Items     []Item     `json:"items,omitempty"`
	Model     string     `json:"model,omitempty"`
	AgentType string     `json:"agentType,omitempty"`
	Usage     *TaskUsage `json:"usage,omitempty"`
	Output    string     `json:"output,omitempty"`
	Truncated bool       `json:"truncated,omitempty"`
}

// QueuedMessage is a prompt waiting for the current turn to end.
type QueuedMessage struct {
	ID         string `json:"id"`
	Text       string `json:"text"`
	ImageCount int    `json:"imageCount,omitempty"`
	// Parts are the texts it was grouped from: they go together, as one prompt.
	Parts []string `json:"parts,omitempty"`
}

// NewestItem is the item that came last to a timeline, and when (epoch
// milliseconds).
type NewestItem struct {
	ID string `json:"id"`
	At int64  `json:"at"`
}

// Image is an attachment the agent looks at: an image, or a PDF it reads
// as a document.
type Image struct {
	MediaType string `json:"mediaType"`
	Data      string `json:"data"` // base64, no data: prefix
}

// MediaTypePDF is the one non-image attachment agents read.
const MediaTypePDF = "application/pdf"

// IsPDF reports whether the attachment is a PDF.
func (i Image) IsPDF() bool { return i.MediaType == MediaTypePDF }

// TakenMessage is a user message handed back to the composer: a queued one
// being edited, or the last one taken back before the agent used it.
type TakenMessage struct {
	Text   string  `json:"text"`
	Images []Image `json:"images"`
}

// Delivery is how a prompt goes to the agent.
type Delivery struct {
	Images []Image
	// Now hands it to the agent within the turn it is on (steer) instead of
	// after it.
	Now bool
	// UUID is the id the agent records the message under, so it can be
	// rewound to (files included) or forked from later.
	UUID string
	// ifFree sends only to an agent nothing else has (see SendIfFree).
	ifFree bool
}

// ContextRow is one part of the conversation's space.
type ContextRow struct {
	Label  string `json:"label"`
	Tokens int    `json:"tokens"`
	Kind   string `json:"kind"` // used | reserved | free | deferred
}

// ContextEntry is one item inside a bigger part (a tool, a memory file).
type ContextEntry struct {
	Name   string `json:"name"`
	Tokens int    `json:"tokens"`
}

// ContextGroup lists what one bigger part is made of, largest first.
type ContextGroup struct {
	Label string         `json:"label"`
	Items []ContextEntry `json:"items"`
}

// ContextBreakdown is what is taking up the conversation's space. Agents
// that report only totals leave Rows empty.
type ContextBreakdown struct {
	Used    int            `json:"used"`
	Max     int            `json:"max"`
	Model   string         `json:"model,omitempty"`
	Rows    []ContextRow   `json:"rows"`
	Details []ContextGroup `json:"details,omitempty"`
	// AutoCompact is when the agent summarises on its own. Nil when that
	// can't be changed: it has no such setting, or the user switched it off.
	AutoCompact *AutoCompact `json:"autoCompact,omitempty"`
}

// AutoCompact is when the agent summarises the conversation by itself.
type AutoCompact struct {
	// Window is the size chosen for this chat; 0 leaves it to the agent.
	Window int `json:"window,omitempty"`
	// Auto is the size the agent picks by itself, once it has said.
	Auto int `json:"auto,omitempty"`
	// At is how many tokens in it happens, once that is known.
	At int `json:"at,omitempty"`
}

// AutoCompactWindows are the sizes a conversation can be held to before the
// agent summarises it. An agent whose model holds less uses all it has.
var AutoCompactWindows = []int{1_000_000, 500_000, 400_000, 300_000, 200_000}

// Approval is a permission, plan or question the agent needs answered.
type Approval struct {
	ID             string     `json:"id"`
	ToolName       string     `json:"toolName"`
	Title          string     `json:"title"`
	Reason         string     `json:"reason,omitempty"`
	Input          any        `json:"input,omitempty"`
	CanAlwaysAllow bool       `json:"canAlwaysAllow,omitempty"`
	ReadOnly       bool       `json:"readOnly,omitempty"`
	Questions      []Question `json:"questions,omitempty"`
	Plan           *Plan      `json:"plan,omitempty"`
	Form           *Form      `json:"form,omitempty"`
	// Changes are values the user knows by name (the app's settings) that it
	// would change.
	Changes []ApprovalChange `json:"changes,omitempty"`
	// Diff is what an edit changes, where the agent says so beside its input.
	Diff string `json:"diff,omitempty"`
	// ItemID is the timeline item it is about.
	ItemID string `json:"itemId,omitempty"`
	// Harmless are fields of the input its adapter vouches for as changing
	// nothing about what runs. They stand among the details.
	Harmless []string `json:"harmless,omitempty"`

	// The rest is found out as it is put to the user (see Inspected).

	// Unknown are the fields the app has no name for.
	Unknown []string `json:"unknown,omitempty"`
	// Odd is what in it can't be seen, or reads as something else.
	Odd []OddText `json:"odd,omitempty"`
	// Folder is where the session works and Home the user's own folder, for
	// how paths are shown.
	Folder string `json:"folder,omitempty"`
	Home   string `json:"home,omitempty"`
}

// ApprovalChange is one named value, as it is and as it would be. Text is
// free text, shown as a block; an empty From is nothing written yet.
type ApprovalChange struct {
	Name string `json:"name"`
	From string `json:"from"`
	To   string `json:"to"`
	Text bool   `json:"text,omitempty"`
}

// Plan is a plan the agent wants approved before it starts.
type Plan struct {
	Text     string `json:"text"`
	FilePath string `json:"filePath,omitempty"`
}

// Form asks the user for values (an MCP elicitation).
type Form struct {
	Fields []FormField `json:"fields"`
	URL    string      `json:"url,omitempty"`
}

// Question is one multiple-choice prompt from the agent.
type Question struct {
	Question    string           `json:"question"`
	Header      string           `json:"header,omitempty"`
	Options     []QuestionOption `json:"options"`
	MultiSelect bool             `json:"multiSelect,omitempty"`
}

// QuestionOption is one answer choice.
type QuestionOption struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

// ApprovalResponse is the user's answer to an Approval.
type ApprovalResponse struct {
	Decision string            `json:"decision"` // allow | allow-always | deny | submit | answer
	Answers  map[string]string `json:"answers,omitempty"`
	Values   map[string]any    `json:"values,omitempty"`  // submit
	Plan     string            `json:"plan,omitempty"`    // allow: the plan as edited
	Message  string            `json:"message,omitempty"` // deny: why, or what to change
}

// State is the snapshot sent to the frontend.
type State struct {
	SessionID string `json:"sessionId"`
	// Seq orders snapshots: a higher one is newer.
	Seq            int64  `json:"seq,omitempty"`
	Items          []Item `json:"items"`
	Working        bool   `json:"working"`
	PermissionMode string `json:"permissionMode,omitempty"`
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	// Boosts is what the user turned on, whether or not the model has it.
	Boosts Boosts `json:"boosts,omitzero"`
	// NextAgent is another agent picked to answer the next message: the mode,
	// model, effort and boosts here are then that one's.
	NextAgent   string `json:"nextAgent,omitempty"`
	Suggestion  string `json:"suggestion,omitempty"`
	Error       string `json:"error,omitempty"`
	CanRetry    bool   `json:"canRetry,omitempty"`
	Activity    string `json:"activity,omitempty"` // thinking | tool_use | editing | …
	ContextUsed int    `json:"contextUsed,omitempty"`
	ContextMax  int    `json:"contextMax,omitempty"`
	NextStep    string `json:"nextStep,omitempty"`
	// Pending approvals live in the snapshot so a remounted panel shows them.
	Approvals       []Approval       `json:"approvals,omitempty"`
	BackgroundTasks []BackgroundTask `json:"backgroundTasks,omitempty"`
	Queued          []QueuedMessage  `json:"queued,omitempty"`
	CanUndoRewind   bool             `json:"canUndoRewind,omitempty"`
	// TurnStartedAt is when the turn under way began, epoch milliseconds, and
	// Newest what came last: a chat opened mid-turn goes on counting from them.
	TurnStartedAt int64       `json:"turnStartedAt,omitempty"`
	Newest        *NewestItem `json:"newest,omitempty"`
	// Steers: a message sent mid-turn joins that turn rather than waiting
	// for it to end. False until the agent is running.
	Steers bool `json:"steers,omitempty"`
	// MidTurn is which settings the agent applies to the turn under way. Nil
	// until the agent is running.
	MidTurn *MidTurnChanges `json:"midTurn,omitempty"`
}

// MidTurnChanges is what a running agent can change while a turn is in
// progress; the rest waits for its next one.
type MidTurnChanges struct {
	PermissionMode bool `json:"permissionMode"`
	Model          bool `json:"model"`
	Effort         bool `json:"effort"`
}

// Event is a coalesced push to the UI.
type Event struct {
	Type      string `json:"type"` // state | meta (state without its items) | item | working | error | cleared | side-state | side-item | side-working | side-error | side-cleared
	SessionID string `json:"sessionId"`
	// Seq is set on state, meta and working: one lower than what was already
	// applied is out of date.
	Seq     int64  `json:"seq,omitempty"`
	State   *State `json:"state,omitempty"`
	Item    *Item  `json:"item,omitempty"`
	Working *bool  `json:"working,omitempty"`
	// TurnStartedAt goes with working, when it is true.
	TurnStartedAt int64  `json:"turnStartedAt,omitempty"`
	Error         string `json:"error,omitempty"`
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
