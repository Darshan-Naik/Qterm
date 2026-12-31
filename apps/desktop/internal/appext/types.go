package appext

import "qterm/internal/chat"

// Capability strings an extension may request. Storage, own UI, and own
// commands need no grant.
var Capabilities = []string{
	"workspace:read",
	"sessions:control",
	"connectors:read",
	"chat:read",
	"bots:read",
	"bots:control",
	"pullRequests:read",
	"git:read",
	"files:read",
	"files:write",
	"terminals:read",
	"terminals:control",
	"usage:read",
	"system:control",
	"notifications",
	"clipboard",
	"shell:open",
	"system:read",
	"network",
	"agent:tools",
}

// CapabilityLabels are one-line descriptions shown where the user grants them.
var CapabilityLabels = map[string]string{
	"workspace:read":    "See your projects and sessions",
	"sessions:control":  "Start sessions, send prompts and interrupt agents",
	"connectors:read":   "See which MCP servers and connectors are connected",
	"chat:read":         "Read conversations",
	"bots:read":         "See your bots and their jobs",
	"bots:control":      "Change a bot's mood",
	"pullRequests:read": "See your projects' pull requests",
	"git:read":          "See your projects' branches and changes",
	"files:read":        "Read files in your projects",
	"files:write":       "Change files in your projects",
	"terminals:read":    "See your terminals and what they print",
	"terminals:control": "Open terminals and type into them",
	"usage:read":        "See how much of your agent plans is used",
	"system:control":    "Keep this Mac awake",
	"notifications":     "Show notifications",
	"clipboard":         "Read and write the clipboard",
	"shell:open":        "Open links in your browser",
	"system:read":       "See CPU and memory use on this Mac",
	"network":           "Reach the internet from its panels",
	"agent:tools":       "Give agents new tools",
}

const (
	ManifestFileName   = "qterm-extension.json"
	ManifestVersion    = 1
	SDKPath            = "/__sdk.js"
	MessageMarker      = "__qterm"
	MaxLogLines        = 400
	MaxContributeItems = 64
	MaxStorageBytes    = 5 * 1024 * 1024
	SettingsStorageKey = "__settings"
)

// Source is where an installed extension lives. Kind is one of:
// zip (unpacked from an archive), folder (copied), link (runs from where it
// is), url (downloaded), catalog (apps/extensions on GitHub at tree Sha),
// builtin (the copy that shipped with the app), user (older zip/folder installs).
type Source struct {
	Kind     string `json:"kind"`
	Location string `json:"location"`
	Sha      string `json:"sha,omitempty"`
}

// Record is what Persistence keeps for an installed extension.
type Record struct {
	ID          string `json:"id"`
	Enabled     bool   `json:"enabled"`
	Source      Source `json:"source"`
	InstalledAt int64  `json:"installedAt"`
	// Granted is what the user agreed to. A manifest that later asks for
	// more gets only these until they approve again.
	Granted           []string `json:"granted"`
	BackgroundGranted bool     `json:"backgroundGranted"`
	// AutoUpdate off = a catalog install waits for the user. nil = on.
	AutoUpdate *bool `json:"autoUpdate,omitempty"`
}

// LogLine is one line of an extension's background log.
type LogLine struct {
	TS    int64  `json:"ts"`
	Level string `json:"level"` // info | error
	Text  string `json:"text"`
}

// Info is an extension as the list UI sees it.
type Info struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Version      string   `json:"version"`
	Description  string   `json:"description"`
	Author       string   `json:"author"`
	Error        string   `json:"error,omitempty"`
	Enabled      bool     `json:"enabled"`
	Source       Source   `json:"source"`
	Homepage     string   `json:"homepage,omitempty"`
	Screenshots  []string `json:"screenshots,omitempty"`
	Capabilities []string `json:"capabilities"`
	Granted      []string `json:"granted"`
	// Pending is asked for in the manifest but not granted.
	Pending     []string    `json:"pending"`
	Background  string      `json:"background"` // none|running|stopped|needs-approval|failed
	Contributes Contributes `json:"contributes"`
	Logs        []LogLine   `json:"logs"`
	AutoUpdate  bool        `json:"autoUpdate"`
	HasMain     bool        `json:"hasMain"`
	// Rev goes up on every reload, so pages re-read their files.
	Rev int `json:"rev"`
	// Paused: every extension is held off at once. Enabled keeps what the
	// user chose for this one.
	Paused bool `json:"paused"`
}

// Manifest describes one extension folder.
type Manifest struct {
	ManifestVersion int    `json:"manifestVersion"`
	ID              string `json:"id"`
	Name            string `json:"name"`
	Version         string `json:"version"`
	Description     string `json:"description,omitempty"`
	Author          string `json:"author,omitempty"`
	Homepage        string `json:"homepage,omitempty"`
	// Screenshots are images of it in use; the first is its cover.
	Screenshots  []string    `json:"screenshots,omitempty"`
	Main         string      `json:"main,omitempty"`
	Capabilities []string    `json:"capabilities"`
	Contributes  Contributes `json:"contributes"`
	// Warnings are parts of the manifest that were left out (an unknown
	// capability from a newer app). Logged on load, never granted.
	Warnings []string `json:"-"`
}

// BaseThemes an extension theme may build on (Qterm appearance modes).
var BaseThemes = []string{"dark", "modern-dark", "light", "high-contrast"}

// baseThemeAliases are other names a manifest may use for the same base.
var baseThemeAliases = map[string]string{
	"vscode":             "modern-dark",
	"high-contrast-dark": "high-contrast",
}

// StyleScopes limit where an injected stylesheet applies.
var StyleScopes = []string{"app", "panel", "overlay", "quick-entry"}

// Contributes lists UI and tools the extension adds.
type Contributes struct {
	Themes []Theme `json:"themes,omitempty"`
	// IconThemes draw file and folder icons, picked apart from the theme.
	IconThemes []IconTheme `json:"iconThemes,omitempty"`
	Styles     []Style     `json:"styles,omitempty"`
	// Fonts are on while the extension is, under any theme; a theme's own win.
	Fonts     *Fonts            `json:"fonts,omitempty"`
	TitleBar  []BarItem         `json:"titleBar,omitempty"`
	BottomBar []BottomBarItem   `json:"bottomBar,omitempty"`
	Sidebar   []SidebarView     `json:"sidebar,omitempty"`
	Commands  []Command         `json:"commands,omitempty"`
	Settings  []Setting         `json:"settings,omitempty"`
	Panels    []Panel           `json:"panels,omitempty"`
	Windows   []Window          `json:"windows,omitempty"`
	Dialogs   []Dialog          `json:"dialogs,omitempty"`
	Chat      *ChatContribute   `json:"chat,omitempty"`
	Bots      *BotsContribute   `json:"bots,omitempty"`
	Orbs      *OrbsContribute   `json:"orbs,omitempty"`
	Tools     []Tool            `json:"tools,omitempty"`
	Editor    *EditorContribute `json:"editor,omitempty"`

	warnings []string
}

// EditorContribute extends the file viewer. LineNotes: the background
// script writes a note after the cursor's line (provideLineNote).
type EditorContribute struct {
	LineNotes bool `json:"lineNotes,omitempty"`
}

// LineNoteRequest is what the file viewer asks: the cursor's line (from 1)
// in a project file. Version changes whenever the file on disk does.
type LineNoteRequest struct {
	ProjectID string `json:"projectId"`
	Path      string `json:"path"`
	Line      int    `json:"line"`
	Version   int64  `json:"version"`
}

// LineNote is one extension's answer: a short line and markdown for hover.
type LineNote struct {
	ExtensionID string `json:"extensionId"`
	Text        string `json:"text"`
	Hover       string `json:"hover,omitempty"`
}

// Theme is an appearance palette the extension adds. Every field but ID and
// Label is optional: a theme can change two colours, or only the fonts.
type Theme struct {
	ID       string            `json:"id"`
	Label    string            `json:"label"`
	Base     string            `json:"base"` // one of BaseThemes
	Colors   map[string]string `json:"colors"`
	Terminal map[string]string `json:"terminal,omitempty"`
	Fonts    *Fonts            `json:"fonts,omitempty"`
	// Radius is the base corner radius, a length like "0.5rem" or "6px".
	Radius string `json:"radius,omitempty"`
	// Style is a stylesheet on only while the theme is.
	Style string `json:"style,omitempty"`
	// Editor is a VS Code colour theme file for the code editor and code
	// shown in chat and diffs.
	Editor string `json:"editor,omitempty"`
	// EditorTheme is Editor's contents, read when the extension loads.
	EditorTheme *EditorTheme `json:"editorTheme,omitempty"`
	// IconTheme is one of the extension's own iconThemes, put on with it.
	IconTheme string `json:"iconTheme,omitempty"`
}

// IconTheme is a set of file and folder icons: a VS Code icon-theme file,
// and optionally one JSON file holding every SVG by icon name, so a large
// set doesn't ship as hundreds of files.
type IconTheme struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Path  string `json:"path"`
	Icons string `json:"icons,omitempty"`
}

// ThemeFontKeys are the fonts a theme or contributes.fonts may set.
var ThemeFontKeys = []string{"sans", "mono", "terminal"}

// Fonts are CSS font stacks by what they set, plus font files to load.
type Fonts struct {
	Sans     string     `json:"sans,omitempty"`
	Mono     string     `json:"mono,omitempty"`
	Terminal string     `json:"terminal,omitempty"`
	Faces    []FontFace `json:"faces,omitempty"`
}

// FontFace is a font file in the extension, loaded under Family.
type FontFace struct {
	Family string `json:"family"`
	File   string `json:"file"`
	Weight string `json:"weight,omitempty"` // "400", "100 900", "bold"
	Style  string `json:"style,omitempty"`  // normal | italic | oblique
}

// EditorTheme is what the editor reads of a VS Code colour theme: its
// editor colours and its TextMate token rules.
type EditorTheme struct {
	Colors      map[string]string `json:"colors"`
	TokenColors []TokenColor      `json:"tokenColors"`
}

// TokenColor is one TextMate rule. No Scope = the default text colour.
type TokenColor struct {
	Scope    []string      `json:"scope,omitempty"`
	Settings TokenSettings `json:"settings"`
}

// TokenSettings is how a rule draws its tokens.
type TokenSettings struct {
	Foreground string `json:"foreground,omitempty"`
	FontStyle  string `json:"fontStyle,omitempty"`
}

// Style is a CSS file injected into named scopes.
type Style struct {
	File    string   `json:"file"`
	Windows []string `json:"windows,omitempty"` // StyleScopes; empty = all
}

// Dialog is a modal extension page.
type Dialog struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Entry  string `json:"entry"`
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
}

// ChatContribute adds chat blocks, actions, and optional timeline.
type ChatContribute struct {
	Blocks          []ChatBlock     `json:"blocks,omitempty"`
	ComposerActions []ChatAction    `json:"composerActions,omitempty"`
	MessageActions  []MessageAction `json:"messageActions,omitempty"`
	Timeline        *ChatTimeline   `json:"timeline,omitempty"`
}

// ChatBlock renders a fenced language via an extension page.
type ChatBlock struct {
	Language string `json:"language"`
	Entry    string `json:"entry"`
	Height   int    `json:"height,omitempty"`
}

// ChatAction is a composer or message toolbar action.
type ChatAction struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Icon    string `json:"icon,omitempty"`
	Command string `json:"command"`
}

// MessageAction is a ChatAction limited to user/assistant/both.
type MessageAction struct {
	ChatAction
	On string `json:"on,omitempty"` // user | assistant | both
}

// ChatTimeline replaces the conversation timeline with an extension page.
type ChatTimeline struct {
	Entry string `json:"entry"`
	Title string `json:"title,omitempty"`
}

// BotsContribute supplies faces, poses, and moods for bots.
type BotsContribute struct {
	Faces []BotFace                 `json:"faces,omitempty"`
	Poses map[string]map[string]any `json:"poses,omitempty"`
	Moods map[string]map[string]any `json:"moods,omitempty"`
}

// BotFace is an avatar image (with optional pose/mood variants).
type BotFace struct {
	ID     string            `json:"id"`
	Label  string            `json:"label"`
	Image  string            `json:"image"`
	Color  string            `json:"color,omitempty"`
	States map[string]string `json:"states,omitempty"`
}

// OrbsContribute is a way of drawing what agents are doing: an image per
// state. It is a choice beside the app's own, used once the user picks it.
type OrbsContribute struct {
	// Label is what the choice is called; the extension's name without one.
	Label string `json:"label,omitempty"`
	// Tint takes only the images' shape and draws it in the colour an orb
	// would have.
	Tint   bool              `json:"tint,omitempty"`
	States map[string]string `json:"states"`
}

// BarItem is a title-bar button or popover.
type BarItem struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Icon    string `json:"icon,omitempty"`
	Command string `json:"command,omitempty"`
	Entry   string `json:"entry,omitempty"`
	Width   int    `json:"width,omitempty"`
	Height  int    `json:"height,omitempty"`
	Hidden  bool   `json:"hidden,omitempty"`
	Order   int    `json:"order,omitempty"`
}

// BottomBarItem is a bottom-bar chip.
type BottomBarItem struct {
	BarItem
	Align string `json:"align,omitempty"` // left | right
}

// SidebarView is a sidebar tab or block.
type SidebarView struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Icon      string `json:"icon,omitempty"`
	Entry     string `json:"entry"`
	Side      string `json:"side"` // left | right
	Placement string `json:"placement,omitempty"`
	Height    int    `json:"height,omitempty"`
	Hidden    bool   `json:"hidden,omitempty"`
	When      string `json:"when,omitempty"`
	Order     int    `json:"order,omitempty"`
}

// Command is a palette or keybinding entry.
type Command struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Icon       string `json:"icon,omitempty"`
	Keybinding string `json:"keybinding,omitempty"`
	Open       string `json:"open,omitempty"`
}

// Setting is an extension preference drawn under Settings.
type Setting struct {
	Key         string          `json:"key"`
	Title       string          `json:"title"`
	Description string          `json:"description,omitempty"`
	Type        string          `json:"type"` // boolean | string | number | select
	Default     any             `json:"default,omitempty"`
	Options     []SettingOption `json:"options,omitempty"`
}

// SettingOption is one select choice.
type SettingOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// Panel is a workspace tab.
type Panel struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Icon  string `json:"icon,omitempty"`
	Entry string `json:"entry"`
}

// Window is a floating extension window.
type Window struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Entry       string `json:"entry"`
	Width       int    `json:"width,omitempty"`
	Height      int    `json:"height,omitempty"`
	MinWidth    int    `json:"minWidth,omitempty"`
	MinHeight   int    `json:"minHeight,omitempty"`
	Resizable   *bool  `json:"resizable,omitempty"`
	Frame       *bool  `json:"frame,omitempty"`
	Transparent *bool  `json:"transparent,omitempty"`
	AlwaysOnTop *bool  `json:"alwaysOnTop,omitempty"`
}

// Tool is an agent tool answered by the background script.
type Tool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema,omitempty"`
}

// ActivityBucket is one session shown in agent activity.
type ActivityBucket struct {
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Project   string `json:"project,omitempty"`
	Color     string `json:"color,omitempty"`
}

// Activity is sessions waiting, done, or running.
type Activity struct {
	Input   []ActivityBucket `json:"input"`
	Done    []ActivityBucket `json:"done"`
	Running []ActivityBucket `json:"running"`
}

// What an agent at work is doing, as SessionInfo.Doing and the event
// session.doing say it. The names are the API's own: the app's may change.
const (
	DoingThinking   = "thinking"
	DoingSearching  = "searching"
	DoingEditing    = "editing"
	DoingCommand    = "command"
	DoingTool       = "tool"
	DoingConnecting = "connecting"
	DoingCompacting = "compacting"
	// DoingBackground: its turn is over, and what it left running isn't.
	DoingBackground = "background"
)

// SessionInfo is a session summary for host API callers.
type SessionInfo struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ProjectID string `json:"projectId"`
	Cwd       string `json:"cwd"`
	Agent     string `json:"agent,omitempty"`
	View      string `json:"view,omitempty"`
	State     string `json:"state,omitempty"`
	// Doing is what State's "running" is made of (see Doing*), "" at rest.
	// Always sent, so an extension can tell an app that says from one that
	// doesn't.
	Doing string `json:"doing"`
	// Worktree is the name of the worktree it works in, when that isn't the
	// project's own folder.
	Worktree  string `json:"worktree,omitempty"`
	IsBot     bool   `json:"isBot"`
	CreatedAt int64  `json:"createdAt"`
	// ExtensionID is the extension that started it, if one did.
	ExtensionID string `json:"extensionId,omitempty"`
	// Background runs are listed under their extension and archived once
	// their turn is done.
	Background bool `json:"background"`
	Archived   bool `json:"archived"`
	// ReadOnly sessions (a bot's worker, a released team member) are only
	// to be read, by the user and extensions alike.
	ReadOnly bool `json:"readOnly,omitempty"`
}

// CreateSessionRequest is sessions.create as the app receives it.
type CreateSessionRequest struct {
	ExtensionID    string
	ProjectID      string
	Name           string
	Cwd            string
	Agent          string // "" = the default agent
	View           string // "" | cli | chat
	Model          string
	Effort         string
	PermissionMode string
	Prompt         string
	Reveal         bool
	Background     bool
}

// AgentInfo is one agent a session can be started under (agents.list).
type AgentInfo struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	IsDefault   bool   `json:"isDefault"`
	Chat        bool   `json:"chat"`
	DefaultView string `json:"defaultView"`
	// Models are what the app knows of; empty until the agent has run once.
	Models          []AgentModel `json:"models"`
	PermissionModes []string     `json:"permissionModes"`
}

// AgentModel is one model of an agent, with its effort levels.
type AgentModel struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	Description string   `json:"description,omitempty"`
	Efforts     []string `json:"efforts"`
}

// PermissionModes are the modes sessions.create takes, in the order shown. An
// agent may have only some of them: agents.list says which.
var PermissionModes = chat.ModeOrder

// ProjectInfo is a project summary for host API callers.
type ProjectInfo struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Path  string `json:"path"`
	Color string `json:"color,omitempty"`
	// ParentProjectID is null: a worktree belongs to its project here rather
	// than being one.
	ParentProjectID *string `json:"parentProjectId"`
}

// SystemUsage is CPU and memory for system.usage.
type SystemUsage struct {
	CPUPercent       float64 `json:"cpuPercent"`
	Cores            int     `json:"cores"`
	MemoryUsedBytes  uint64  `json:"memoryUsedBytes"`
	MemoryTotalBytes uint64  `json:"memoryTotalBytes"`
	MemoryPressure   *string `json:"memoryPressure"` // normal|warning|critical or null
	// App is the app and everything it started: Groups added up, so zero
	// without the breakdown.
	App    SystemUsageShare   `json:"app"`
	Groups []SystemUsageGroup `json:"groups"`
}

// SystemUsageShare is a part of the machine's CPU (0 to 100) and memory.
type SystemUsageShare struct {
	CPUPercent  float64 `json:"cpuPercent"`
	MemoryBytes uint64  `json:"memoryBytes"`
}

// SystemUsageGroup is one session/terminal/app/other slice of usage.
type SystemUsageGroup struct {
	Kind        string  `json:"kind"` // session | terminal | app | other
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	ProjectID   *string `json:"projectId"`
	CPUPercent  float64 `json:"cpuPercent"`
	MemoryBytes uint64  `json:"memoryBytes"`
	Processes   int     `json:"processes"`
}

// PullRequest is a PR summary from gh.
type PullRequest struct {
	Number      int    `json:"number"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	State       string `json:"state"`
	Checks      string `json:"checks,omitempty"` // passing | failing | pending | none
	IsDraft     bool   `json:"isDraft"`
	HeadRefName string `json:"headRefName"`
	BaseRefName string `json:"baseRefName"`
	Author      string `json:"author,omitempty"`
	UpdatedAt   string `json:"updatedAt,omitempty"`
}

// PullRequestList is the result of pullRequests.list.
type PullRequestList struct {
	Available bool          `json:"available"`
	PRs       []PullRequest `json:"prs"`
	More      bool          `json:"more"`
	Reason    string        `json:"reason,omitempty"`
}

// LinkedPullRequest ties a PR URL to a session.
type LinkedPullRequest struct {
	URL       string `json:"url"`
	Number    *int   `json:"number"`
	SessionID string `json:"sessionId"`
	Session   string `json:"session"`
	Title     string `json:"title,omitempty"`
	State     string `json:"state,omitempty"`
	Checks    string `json:"checks,omitempty"`
}

// Persistence stores enable/grant records outside this package.
type Persistence interface {
	ListRecords() []Record
	PutRecord(Record)
	UpdateRecord(id string, mutate func(*Record))
	RemoveRecord(id string)
	// Paused is every extension held off at once. SetPaused returns once it
	// is on disk: an extension that takes the app down must not outrun it.
	Paused() bool
	SetPaused(bool)
}

// Terminal is a plain terminal as extensions see it.
type Terminal struct {
	ID string `json:"id"`
	// SessionID is the same id, by its older name.
	SessionID string  `json:"sessionId"`
	Name      string  `json:"name"`
	ProjectID string  `json:"projectId"`
	Cwd       string  `json:"cwd"`
	Command   *string `json:"command"`
	Running   bool    `json:"running"`
	// ExitCode is how the last command in it ended, null when none has.
	ExitCode *int   `json:"exitCode"`
	State    string `json:"state"`
}

// CreateTerminalRequest is terminals.create as the app receives it.
type CreateTerminalRequest struct {
	ProjectID string
	Name      string
	Cwd       string
	Command   string
}

// ToolCaller is the session an agent tool was called from.
type ToolCaller struct {
	SessionID string  `json:"sessionId"`
	ProjectID *string `json:"projectId"`
	Cwd       *string `json:"cwd"`
}

// Banner is a notification an extension asked for. From is the extension's
// own name, shown with it so it can't pass for the app.
type Banner struct {
	From  string
	Title string
	Body  string
}

// HostCallbacks are App-injected hooks so appext never imports main.
type HostCallbacks interface {
	AppName() string
	AppVersion() string
	ListProjects() []ProjectInfo
	ListSessions(projectID string) []SessionInfo
	GetSession(sessionID string) (SessionInfo, bool)
	CreateSession(req CreateSessionRequest) (SessionInfo, error)
	ArchiveSession(sessionID string) error
	RemoveSession(sessionID string) error
	ResetSession(sessionID string) error
	ListAgents() []AgentInfo
	ConnectorsStatus(projectID, agent string, refresh bool) (any, error)
	GitBlame(projectID, path string) (any, error)
	GitCommit(projectID, hash string) (any, error)
	PullRequestForCommit(projectID, hash string) (any, error)
	RefreshEditor()
	PromptSession(sessionID, prompt string) error
	InterruptSession(sessionID string) error
	GetActivity() Activity
	// KeepAwakeStatus is the mode and whether the Mac is held awake now.
	KeepAwakeStatus() map[string]any
	// SetKeepAwake picks off | agents | always.
	SetKeepAwake(mode string) error
	ActiveWorkspace() map[string]any
	GetChat(sessionID string) (any, error)
	ListBots() []map[string]any
	ExpressBot(botID, mood string, durationMs int64) error
	GitStatus(projectID string) (any, error)
	GitBranches(projectID string) (any, error)
	ListFiles(projectID, relPath string) (any, error)
	ReadFile(projectID, relPath string) (any, error)
	WriteFile(projectID, relPath, content string) error
	ListTerminals(projectID string) []Terminal
	CreateTerminal(req CreateTerminalRequest) (Terminal, error)
	// ReadTerminal is the last maxChars of what one printed, as plain text,
	// and whether there was more.
	ReadTerminal(id string, maxChars int) (term Terminal, output string, truncated bool, err error)
	InterruptTerminal(id string) error
	RevealSession(sessionID string) error
	NotifyToast(extensionID, message, description, tone string) error
	ShowNotification(b Banner) error
	ClipboardRead() (string, error)
	ClipboardWrite(text string) error
	UIRequest(extensionID, action string, params map[string]any) error
	// UIAsk is UIRequest for what the user answers. Nil when the main window
	// went away with the question still up.
	UIAsk(extensionID, action string, params map[string]any) (any, error)
	OpenURL(url string) error
	OpenExtensionWindow(extensionID, windowID string, params map[string]any) error
	CloseExtensionWindow(extensionID, windowID string) error
	CloseExtensionWindows(extensionID string)
	ProjectPath(projectID string) (string, error)
	ListPullRequests(projectID, query, state string, include []int) (PullRequestList, error)
	LinkedPullRequests(projectID string) ([]LinkedPullRequest, error)
	OpenPullRequest(projectID string, number int) error
	FocusedSessionID() string
	WriteSession(sessionID, text string) error
	UsageReport() (any, error)
}
