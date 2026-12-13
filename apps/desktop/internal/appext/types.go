package appext

// Capability strings an extension may request. Storage, own UI, and own
// commands need no grant.
var Capabilities = []string{
	"workspace:read",
	"sessions:control",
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
	ManifestFileName    = "qterm-extension.json"
	ManifestVersion     = 1
	SDKPath             = "/__sdk.js"
	MessageMarker       = "__qterm"
	MaxLogLines         = 200
	MaxContributeItems  = 64
	MaxStorageBytes     = 5 * 1024 * 1024
	SettingsStorageKey  = "__settings"
)

// Source is where an installed extension lives.
// Kind is builtin, user, or link.
type Source struct {
	Kind     string `json:"kind"`
	Location string `json:"location"`
}

// Record is what Persistence keeps for an installed extension.
type Record struct {
	ID                string   `json:"id"`
	Enabled           bool     `json:"enabled"`
	Source            Source   `json:"source"`
	InstalledAt       int64    `json:"installedAt"`
	Granted           []string `json:"granted"`
	BackgroundGranted bool     `json:"backgroundGranted"`
}

// LogLine is one line of an extension's background log.
type LogLine struct {
	TS    int64  `json:"ts"`
	Level string `json:"level"` // info | error
	Text  string `json:"text"`
}

// Info is an extension as the list UI sees it.
type Info struct {
	ID           string      `json:"id"`
	Name         string      `json:"name"`
	Version      string      `json:"version"`
	Description  string      `json:"description"`
	Author       string      `json:"author"`
	Error        string      `json:"error,omitempty"`
	Enabled      bool        `json:"enabled"`
	Source       Source      `json:"source"`
	Capabilities []string    `json:"capabilities"`
	Granted      []string    `json:"granted"`
	Background   string      `json:"background"` // none|running|stopped|needs-approval|failed
	Contributes  Contributes `json:"contributes"`
	Logs         []LogLine   `json:"logs"`
}

// Manifest describes one extension folder.
type Manifest struct {
	ManifestVersion int         `json:"manifestVersion"`
	ID              string      `json:"id"`
	Name            string      `json:"name"`
	Version         string      `json:"version"`
	Description     string      `json:"description,omitempty"`
	Author          string      `json:"author,omitempty"`
	Homepage        string      `json:"homepage,omitempty"`
	Main            string      `json:"main,omitempty"`
	Capabilities    []string    `json:"capabilities"`
	Contributes     Contributes `json:"contributes"`
}

// BaseThemes an extension theme may build on (Qterm appearance modes).
var BaseThemes = []string{"dark", "modern-dark", "light", "high-contrast"}

// StyleScopes limit where an injected stylesheet applies.
var StyleScopes = []string{"app", "panel", "overlay", "quick-entry"}

// Contributes lists UI and tools the extension adds.
type Contributes struct {
	Themes    []Theme         `json:"themes,omitempty"`
	Styles    []Style         `json:"styles,omitempty"`
	TitleBar  []BarItem       `json:"titleBar,omitempty"`
	BottomBar []BottomBarItem `json:"bottomBar,omitempty"`
	Sidebar   []SidebarView   `json:"sidebar,omitempty"`
	Commands  []Command       `json:"commands,omitempty"`
	Settings  []Setting       `json:"settings,omitempty"`
	Panels    []Panel         `json:"panels,omitempty"`
	Windows   []Window        `json:"windows,omitempty"`
	Dialogs   []Dialog        `json:"dialogs,omitempty"`
	Chat      *ChatContribute `json:"chat,omitempty"`
	Bots      *BotsContribute `json:"bots,omitempty"`
	Orbs      *OrbsContribute `json:"orbs,omitempty"`
	Tools     []Tool          `json:"tools,omitempty"`
}

// Theme is an appearance palette the extension adds.
type Theme struct {
	ID       string            `json:"id"`
	Label    string            `json:"label"`
	Base     string            `json:"base"` // one of BaseThemes
	Colors   map[string]string `json:"colors"`
	Terminal map[string]string `json:"terminal,omitempty"`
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
	Faces []BotFace                   `json:"faces,omitempty"`
	Poses map[string]map[string]any   `json:"poses,omitempty"`
	Moods map[string]map[string]any   `json:"moods,omitempty"`
}

// BotFace is an avatar image (with optional pose/mood variants).
type BotFace struct {
	ID     string            `json:"id"`
	Label  string            `json:"label"`
	Image  string            `json:"image"`
	Color  string            `json:"color,omitempty"`
	States map[string]string `json:"states,omitempty"`
}

// OrbsContribute replaces activity orb art per state.
type OrbsContribute struct {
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

// SessionInfo is a session summary for host API callers.
type SessionInfo struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ProjectID string `json:"projectId"`
	Cwd       string `json:"cwd"`
	Agent     string `json:"agent,omitempty"`
	View      string `json:"view,omitempty"`
	State     string `json:"state,omitempty"`
	IsBot     bool   `json:"isBot"`
	CreatedAt int64  `json:"createdAt"`
}

// ProjectInfo is a project summary for host API callers.
type ProjectInfo struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Path           string `json:"path"`
	Color          string `json:"color,omitempty"`
	ParentProjectID string `json:"parentProjectId,omitempty"`
}

// SystemUsage is CPU and memory for system.usage.
type SystemUsage struct {
	CPUPercent        float64            `json:"cpuPercent"`
	MemoryUsedBytes   uint64             `json:"memoryUsedBytes"`
	MemoryTotalBytes  uint64             `json:"memoryTotalBytes"`
	MemoryPressure    *string            `json:"memoryPressure"` // normal|warning|critical or null
	Groups            []SystemUsageGroup `json:"groups"`
}

// SystemUsageGroup is one session/terminal/app/other slice of usage.
type SystemUsageGroup struct {
	Kind      string  `json:"kind"` // session | terminal | app | other
	ID        string  `json:"id"`
	Name      *string `json:"name"`
	ProjectID *string `json:"projectId"`
	CPUPercent float64 `json:"cpuPercent"`
	MemoryBytes uint64 `json:"memoryBytes"`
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
}

// HostCallbacks are App-injected hooks so appext never imports main.
type HostCallbacks interface {
	AppName() string
	AppVersion() string
	ListProjects() []ProjectInfo
	ListSessions(projectID string) []SessionInfo
	GetSession(sessionID string) (SessionInfo, bool)
	CreateSession(projectID, name, cwd, adapterID, view, prompt string) (SessionInfo, error)
	PromptSession(sessionID, prompt string) error
	InterruptSession(sessionID string) error
	GetActivity() Activity
	ActiveWorkspace() map[string]any
	GetChat(sessionID string) (any, error)
	ListBots() []map[string]any
	ExpressBot(botID, mood string, durationMs int64) error
	GitStatus(projectID string) (any, error)
	GitBranches(projectID string) (any, error)
	ListFiles(projectID, relPath string) (any, error)
	ReadFile(projectID, relPath string) (any, error)
	WriteFile(projectID, relPath, content string) error
	ListTerminals() []map[string]any
	CreateTerminal(name, cwd string) (map[string]any, error)
	ReadTerminal(sessionID string, maxBytes int) (string, error)
	InterruptTerminal(sessionID string) error
	RevealSession(sessionID string) error
	NotifyToast(extensionID, message, description, tone string) error
	ShowNotification(title, body string) error
	ClipboardRead() (string, error)
	ClipboardWrite(text string) error
	UIRequest(extensionID, action string, params map[string]any) error
	UIAsk(extensionID, action string, params map[string]any) (any, error)
	OpenURL(url string) error
	OpenExtensionWindow(extensionID, windowID string) error
	CloseExtensionWindow(extensionID, windowID string) error
	CloseExtensionWindows(extensionID string)
	ProjectPath(projectID string) (string, error)
	LinkedPullRequests(projectID string) ([]LinkedPullRequest, error)
	OpenPullRequest(projectID string, number int) error
	FocusedSessionID() string
	WriteSession(sessionID, text string) error
	UsageReport() (any, error)
}
