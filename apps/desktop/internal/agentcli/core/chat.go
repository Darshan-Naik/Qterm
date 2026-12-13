package core

import (
	"errors"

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
	SessionID      string
	Cwd            string
	ResumeID       string
	PermissionMode string
	Model          string
	Effort         string
	Instructions   string
	// SideChat marks an ephemeral side conversation forked from a session.
	SideChat bool
	// AskWhenBlocked asks the user when auto-mode's safety check denies a call.
	AskWhenBlocked bool
	// MCPServers are ACP mcpServers entries (name/command/args/env).
	MCPServers []map[string]any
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

// ChatModel is one selectable model the agent offers.
type ChatModel struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	Description string   `json:"description,omitempty"`
	Efforts     []string `json:"efforts,omitempty"`
}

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
	if f, ok := a.(Featured); ok {
		return f.Features()
	}
	_, chatOK := AsChatter(a)
	return Features{Chat: chatOK}
}

// SkipPluginVersion is true for adapters with no installable plugin snapshot
// (plain shell, etc.). They stay "connected" without outdated prompts.
func SkipPluginVersion(a Adapter) bool {
	return a.RelayPath() == ""
}
