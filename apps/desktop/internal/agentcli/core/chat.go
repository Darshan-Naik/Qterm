package core

import (
	"errors"
	"strings"

	"qterm/internal/chat"
)

// ErrMCPReconnectUnsupported means the live chat connection cannot reconnect
// a single MCP server; callers may reopen the chat session instead.
var ErrMCPReconnectUnsupported = errors.New("mcp reconnect unsupported")

// Features describes optional adapter capabilities for settings / session UI.
type Features struct {
	Chat   bool `json:"chat,omitempty"`
	Resume bool `json:"resume,omitempty"`
	Fork   bool `json:"fork,omitempty"`
	// History: the app can delete the agent's own record of a session.
	History bool `json:"history,omitempty"`
	// AppTools: a chat gets the app's own tools, which bots and orchestrators work
	// through.
	AppTools bool `json:"appTools,omitempty"`
	// TerminalInstructions: it takes the user's standing instructions when it
	// starts in a terminal, not only in a chat.
	TerminalInstructions bool `json:"terminalInstructions,omitempty"`
	// Accounts: it can be signed in to several at once.
	Accounts bool `json:"accounts,omitempty"`
}

// Featured is implemented by adapters that advertise capability flags.
type Featured interface {
	Features() Features
}

// ChatProvider starts and resumes ACP-style (or other) headless chat sessions.
type ChatProvider interface {
	StartChat(opts ChatStartOptions, host ChatHost) (ChatConnection, error)
	LoadChatHistory(cwd, resumeID string) ([]chat.Item, error)
}

// Chatter is an adapter that can drive the chat view without the PTY.
type Chatter interface {
	Chat() ChatProvider
}

// ChatStartOptions opens one conversation with a chat-capable agent.
type ChatStartOptions struct {
	SessionID string
	Cwd       string
	// Env has it run on another account than the CLI's own.
	Env            EnvChange
	ResumeID       string
	PermissionMode string
	Model          string
	Effort         string
	// Boosts are only what the model it starts on has.
	Boosts       chat.Boosts
	Instructions string
	// NewInstructions: they changed since the conversation being continued
	// began. An agent only told them at its start is told again.
	NewInstructions bool
	// SideChat marks an ephemeral side conversation forked from a session.
	SideChat bool
	// Probe: started only to be asked for its models, then closed. No tool servers,
	// nothing kept, and none of the user's choices put to it.
	Probe bool
	// AskWhenBlocked asks the user when auto-mode's safety check denies a call.
	AskWhenBlocked bool
	// MCPServers are ACP mcpServers entries (name/command/args/env).
	MCPServers []map[string]any
	// ReadOnly starts the agent unable to change files (a team role that
	// doesn't write). Each agent enforces it its own way: Claude goes
	// without EditTools, Codex runs in a read-only sandbox, an ACP agent has
	// every edit it asks to make refused. Shell commands still run.
	ReadOnly bool
	// ReadDirs are folders outside Cwd the agent may read without asking.
	// Agents that can read anywhere already ignore them.
	ReadDirs []string
	// AutoCompactWindow is how many tokens the conversation may reach before
	// the agent summarises it; 0 leaves it to the agent. Fixed once the agent
	// is running, and ignored by one that can't set it.
	AutoCompactWindow int
	// DisallowedTools are the agent's own tools this chat goes without.
	// Agents that can't leave a tool out ignore it.
	DisallowedTools []string
	// StepGate is asked before each step the agent takes itself: why it may
	// not, told to the agent, or "" to let it. Agents that can't hold a step
	// ignore it.
	StepGate func(toolName string) string
}

// EditTools are the file-editing tools a read-only Claude chat starts without.
var EditTools = []string{"Edit", "Write", "NotebookEdit"}

// HelperTools are the tools an agent starts helpers of its own with. A bot
// goes without them: it hands work to its workers, where the user can see it
// and the bot stays free.
var HelperTools = []string{"Agent", "Task", "Workflow"}

// neverAsks are the app's tools that change nothing outside the conversation:
// the agent showing its plan, its closing question, or a bot its mood.
var neverAsks = map[string]bool{"update_plan": true, "wrap_up": true, "bot_express": true}

// NeverAsks reports whether a tool call is never something to ask the user
// about. name may carry the prefix an agent gives a server's tools
// ("mcp__qterm__wrap_up").
func NeverAsks(name string) bool {
	i := strings.LastIndex(name, "__")
	return i >= 0 && strings.Contains(name[:i], PluginName) && neverAsks[name[i+2:]]
}

// ChatHost is the app-facing surface a chat connection talks to.
type ChatHost interface {
	UpsertItem(item chat.Item)
	SetWorking(working bool)
	SetMeta(meta ChatMeta)
	SetResumeID(id string)
	SetCommands(commands []ChatCommand)
	SetContext(used, max int)
	// SetSuggestion offers what the user might say next; "" withdraws it.
	SetSuggestion(text string)
	// SetBackgroundTasks replaces the list of work still running between turns.
	SetBackgroundTasks(tasks []chat.BackgroundTask)
	RequestApproval(req ChatApproval, abort <-chan struct{}) (ChatApprovalResponse, error)
	Closed(errMsg string)
}

// ChatTitleHost is an optional ChatHost surface for agent-generated session titles.
type ChatTitleHost interface {
	SetTitle(title string)
}

// SetChatTitle forwards a session title when the host supports it.
func SetChatTitle(host ChatHost, title string) {
	if h, ok := host.(ChatTitleHost); ok && h != nil {
		h.SetTitle(title)
	}
}

// ChatCompactHost is an optional ChatHost surface for agents that say when they
// are summarising the conversation to free up room.
type ChatCompactHost interface {
	SetCompacting(on bool)
}

// SetChatCompacting tells the host a compaction began or ended, when it asks.
func SetChatCompacting(host ChatHost, on bool) {
	if h, ok := host.(ChatCompactHost); ok && h != nil {
		h.SetCompacting(on)
	}
}

// ChatModelsHost is an optional ChatHost surface for an agent that learns more
// of what can be picked as it goes: one that only says what the model in force
// can do has now moved to another.
type ChatModelsHost interface {
	SetModels(models []ChatModel)
}

// SetChatModels tells the host what can be picked now, when it asks.
func SetChatModels(host ChatHost, models []ChatModel) {
	if h, ok := host.(ChatModelsHost); ok && h != nil {
		h.SetModels(models)
	}
}

// ChatMeta is soft session state pushed from the agent.
type ChatMeta struct {
	PermissionMode string
	Model          string
	EffortInUse    string
}

// ChatCommand is a slash command the agent offers.
type ChatCommand struct {
	Name         string `json:"name"`
	Description  string `json:"description,omitempty"`
	ArgumentHint string `json:"argumentHint,omitempty"`
}

// Approval types live in package chat so the chat state can carry them.
type (
	ChatApproval         = chat.Approval
	ChatQuestion         = chat.Question
	ChatQuestionOption   = chat.QuestionOption
	ChatApprovalResponse = chat.ApprovalResponse
)

// ChatConnection is one live headless chat turn-taker.
type ChatConnection interface {
	Send(text string, images []ChatImage, interruptCurrent bool)
	Interrupt() error
	SetPermissionMode(mode string) error
	ListModels() ([]ChatModel, error)
	ListCommands() ([]ChatCommand, error)
	SetModel(model string) error
	SetEffort(effort string) error
	Close()
}

// ChatBooster is an optional ChatConnection surface for an agent some model of
// which has boosts. It takes all that is on, and only what the model in force has.
type ChatBooster interface {
	SetBoosts(boosts chat.Boosts) error
}

// SetChatBoosts turns boosts on and off where the agent has any.
func SetChatBoosts(c ChatConnection, boosts chat.Boosts) error {
	if b, ok := c.(ChatBooster); ok && b != nil {
		return b.SetBoosts(boosts)
	}
	return nil
}

// ChatModes is an optional ChatProvider surface naming the permission modes the
// agent can be held to. One without it can be held to them all.
type ChatModes interface {
	PermissionModes() []string
}

// ProviderModes is the modes a provider says it can be held to; nil for all.
func ProviderModes(p ChatProvider) []string {
	if m, ok := p.(ChatModes); ok && m != nil {
		return m.PermissionModes()
	}
	return nil
}

// ChatForker is a ChatProvider that can copy a conversation into a new one
// the agent can resume, leaving the original as it was. Rewind, fork and the
// side chat are built on it; agents without it don't offer them.
type ChatForker interface {
	// ForkChat returns the copy's resume id, or "" when the copy would be
	// empty (the message to stop short of is the first).
	ForkChat(opts ChatForkOptions) (string, error)
	// DiscardChat deletes a copy nobody will resume (a closed side chat).
	DiscardChat(cwd, resumeID string) error
}

// ChatForkOptions names the conversation to copy and where the copy stops.
type ChatForkOptions struct {
	Cwd      string
	ResumeID string
	// The user message the copy stops short of: its id in the agent's
	// record, and its text for when the id never reached the timeline. Both
	// empty copies the whole conversation.
	BeforeUUID string
	BeforeText string
}

// AsChatForker returns the fork surface when the provider has one.
func AsChatForker(p ChatProvider) (ChatForker, bool) {
	f, ok := p.(ChatForker)
	return f, ok && f != nil
}

// PullRequestLinker is an optional ChatProvider surface that reports which
// pull request URLs a specific session raised (from its own transcript).
type PullRequestLinker interface {
	PullRequestURLs(cwd, resumeID string) []string
}

// AsPullRequestLinker returns the PR-link surface when the provider has one.
func AsPullRequestLinker(p ChatProvider) (PullRequestLinker, bool) {
	l, ok := p.(PullRequestLinker)
	return l, ok && l != nil
}

// ChatMCP is an optional ChatConnection surface for live MCP status / reconnect.
type ChatMCP interface {
	MCPServers() ([]map[string]any, error)
	ReconnectMCP(name string) error
}

// AsChatMCP returns the MCP surface when the connection supports it.
func AsChatMCP(c ChatConnection) (ChatMCP, bool) {
	m, ok := c.(ChatMCP)
	return m, ok && m != nil
}

// ChatMCPToggler is an optional ChatConnection surface that turns one MCP
// server off, or back on, for this session alone.
type ChatMCPToggler interface {
	ToggleMCP(name string, enabled bool) error
}

// ChatMCPTool is one tool a connected MCP server offers, named bare.
type ChatMCPTool struct {
	Name        string
	Description string
}

// ChatMCPTools is an optional ChatConnection surface listing the tools one
// connected MCP server offers the session.
type ChatMCPTools interface {
	MCPTools(name string) ([]ChatMCPTool, error)
}

// MCP tool permissions, as the agent's settings have them.
const (
	MCPToolAllow   = "allow"
	MCPToolAsk     = "ask"
	MCPToolBlocked = "blocked"
)

// MCPToolPermissions is an optional ChatProvider surface reading and setting
// what the agent may do with each of a server's tools in a project, without
// asking or at all. Read keys by bare tool name; "*" is a rule for the whole
// server. Set with permission "" clears the tool's own rule.
type MCPToolPermissions interface {
	ReadMCPToolPermissions(cwd, server string) (map[string]string, error)
	SetMCPToolPermission(cwd, server, tool, permission string) error
}

// AsMCPToolPermissions returns the tool-permission surface when the provider has one.
func AsMCPToolPermissions(p ChatProvider) (MCPToolPermissions, bool) {
	t, ok := p.(MCPToolPermissions)
	return t, ok && t != nil
}

// ChatImage is an inline attachment for a prompt: an image, or a PDF.
type ChatImage = chat.Image

// ChatAttachments is an optional ChatConnection surface saying which
// attachments the agent takes, so the app can tell the user about the rest
// instead of the agent dropping them unseen.
type ChatAttachments interface {
	AcceptsAttachment(mediaType string) bool
}

// AcceptsAttachment reports whether the connection takes the media type.
// Connections that don't say are assumed to take images and PDFs alike.
func AcceptsAttachment(c ChatConnection, mediaType string) bool {
	if a, ok := c.(ChatAttachments); ok && a != nil {
		return a.AcceptsAttachment(mediaType)
	}
	return true
}

// ChatContextReader is an optional ChatConnection surface that says what is
// taking up the conversation's space, part by part.
type ChatContextReader interface {
	ReadContext() (*chat.ContextBreakdown, error)
}

// ContextFill is the breakdown for an agent that says only how full its
// conversation is, not with what; nil before it has said.
func ContextFill(used, size int) *chat.ContextBreakdown {
	if size <= 0 || used <= 0 {
		return nil
	}
	return &chat.ContextBreakdown{Used: used, Max: size, Rows: chat.NonEmptyRows(
		chat.ContextRow{Label: "Conversation so far", Tokens: used, Kind: "used"},
		chat.ContextRow{Label: "Free space", Tokens: size - used, Kind: "free"},
	)}
}

// ChatModel is one selectable model the agent offers.
type ChatModel = chat.ModelInfo

// Launcher builds a shell command to type into a new agent PTY (cli view).
type Launcher interface {
	LaunchCommand(opts LaunchOptions) (string, error)
}

// LaunchOptions parameterize a terminal launch command.
type LaunchOptions struct {
	SessionID string
	Cwd       string
	ResumeID  string
	ExtraArgs string
	// Instructions are the user's standing ones, and MCPServers what it gets
	// besides its own; DataDir is where the app keeps the files they are handed
	// over in.
	Instructions string
	MCPServers   []NamedMCPServer
	DataDir      string
}

// AsChatter returns the chat provider when the adapter supports it.
func AsChatter(a Adapter) (ChatProvider, bool) {
	c, ok := a.(Chatter)
	if !ok || c == nil {
		return nil, false
	}
	p := c.Chat()
	return p, p != nil
}

// AsLauncher returns a launch command builder when the adapter supports it.
func AsLauncher(a Adapter) (Launcher, bool) {
	l, ok := a.(Launcher)
	return l, ok && l != nil
}

// AdapterFeatures returns advertised features (empty when unset).
func AdapterFeatures(a Adapter) Features {
	provider, chatOK := AsChatter(a)
	features := Features{Chat: chatOK}
	if f, ok := a.(Featured); ok {
		features = f.Features()
	}
	_, features.Accounts = AccountsOf(a)
	_, toolless := provider.(ToollessChat)
	features.AppTools = features.Chat && !toolless
	features.TerminalInstructions = TakesInstructions(a)
	return features
}

// ToollessChat marks a ChatProvider whose agent can't be handed the app's
// tools, so it can chat but not run a bot or sit on an orchestrator.
type ToollessChat interface {
	WithoutAppTools()
}

// ChatResumesAnywhere is an optional ChatProvider surface for an agent that
// keeps its conversations by id, not by folder.
type ChatResumesAnywhere interface {
	ResumesAnywhere() bool
}

// SkipPluginVersion is true for adapters with no installable plugin snapshot
// (plain shell, etc.). They stay "connected" without outdated prompts.
func SkipPluginVersion(a Adapter) bool {
	return a.RelayPath() == ""
}

// ChatSteerer is an optional ChatConnection surface saying whether Send with
// interruptCurrent folds the message into the turn in progress. Where it
// can't, that stops the turn instead, so a message is only steered in where
// this holds.
type ChatSteerer interface {
	CanSteer() bool
}

// CanSteer reports whether the connection takes messages mid-turn.
func CanSteer(c ChatConnection) bool {
	s, ok := c.(ChatSteerer)
	return ok && s != nil && s.CanSteer()
}

// ChatMidTurnChanger is an optional ChatConnection surface saying which
// settings take effect in a turn already under way. The app tells the user
// when one waits for the next turn.
type ChatMidTurnChanger interface {
	MidTurnChanges() chat.MidTurnChanges
}

// MidTurnChanges is what the connection says it can change mid-turn; nil
// when it doesn't say.
func MidTurnChanges(c ChatConnection) *chat.MidTurnChanges {
	m, ok := c.(ChatMidTurnChanger)
	if !ok || m == nil {
		return nil
	}
	changes := m.MidTurnChanges()
	return &changes
}

// ChatRecordedSender is an optional ChatConnection surface that sends a
// message under the id the agent should record it by, so it can be rewound
// to or forked from later without reloading the conversation.
type ChatRecordedSender interface {
	SendRecorded(text string, images []ChatImage, interruptCurrent bool, uuid string)
}

// ChatQueueCanceler is an optional ChatConnection surface that stops the
// turn and drops messages steered into it the agent hasn't read yet,
// returning their ids so the app can hand them back.
type ChatQueueCanceler interface {
	InterruptCancelQueued() ([]string, error)
}

// ChatFileRewind is what putting files back to an earlier message did, or
// would do on a dry run.
type ChatFileRewind struct {
	OK           bool   `json:"ok"`
	FilesChanged int    `json:"filesChanged,omitempty"`
	Error        string `json:"error,omitempty"`
}

// ChatFileRewinder is an optional ChatConnection surface for agents that
// snapshot files before editing them: it puts the files the agent changed
// back to how they were when the user message uuid was sent. dryRun only
// counts what would change.
type ChatFileRewinder interface {
	RewindFiles(uuid string, dryRun bool) (ChatFileRewind, error)
}

// ChatTasks is an optional ChatConnection surface for the work an agent
// runs in the background: what a task has done so far, and stopping it.
type ChatTasks interface {
	ReadTask(taskID, kind string) (chat.TaskLog, error)
	StopTask(taskID string) error
}
