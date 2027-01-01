package config

import (
	"strings"
	"time"
)

const (
	DefaultFontSize = 12
	MinFontSize     = 10
	MaxFontSize     = 24

	DefaultScope = "_default"

	// DefaultTheme follows the system appearance.
	DefaultTheme = "system"

	DefaultSidebarWidth = 240
	MinSidebarWidth     = 180
	MaxSidebarWidth     = 480

	DefaultUiZoom = 100
	MinUiZoom     = 80
	MaxUiZoom     = 150
	UiZoomStep    = 10

	// DefaultIDE empty means first installed editor from the Open in IDE catalog.
	DefaultIDE = ""

	DefaultNotifyCommandMinSec = 8
	MinNotifyCommandMinSec     = 3
	MaxNotifyCommandMinSec     = 120

	// Motion levels: the Mac's own Reduce Motion choice, full animation,
	// reduced (shorter, slower), or off.
	MotionSystem  = "system"
	MotionFull    = "full"
	MotionReduced = "reduced"
	MotionOff     = "off"
	// DefaultMotionLevel is what an empty MotionLevel means.
	DefaultMotionLevel = MotionSystem

	// Activity styles: how what agents are doing is drawn. ActivityExtension
	// is followed by the id of the extension whose art it is.
	ActivityOrbs      = "orbs"
	ActivityLoaders   = "loaders"
	ActivityExtension = "extension:"
	// DefaultActivityStyle is what an empty ActivityStyle means.
	DefaultActivityStyle = ActivityOrbs

	// Keep awake modes. Off leaves sleep to the system; agents holds only while
	// an agent session is working; always holds while Qterm is open.
	KeepAwakeOff    = "off"
	KeepAwakeAgents = "agents"
	KeepAwakeAlways = "always"
	// DefaultKeepAwakeMode applies when the config has none.
	DefaultKeepAwakeMode = KeepAwakeOff

	// Notch modes. Always shows agents at work and opens on hover;
	// notifications stays out of sight until something wants the user; off
	// leaves everything to macOS notifications.
	NotchAlways        = "always"
	NotchNotifications = "notifications"
	NotchOff           = "off"
	// DefaultNotchMode applies when the config has none.
	DefaultNotchMode = NotchAlways

	// DefaultComposerGlow: the chat box glows while the agent works.
	DefaultComposerGlow = true

	// DefaultShowLiveUsage: the title bar shows live provider limits.
	DefaultShowLiveUsage = true

	// DefaultChatMode is the permission mode the user's chats with an agent start
	// in until they pick one in a chat: full access (chat.ModeFullAccess).
	DefaultChatMode = "full-access"
)

// NormalizeMotionLevel maps unknown or empty values to the default.
func NormalizeMotionLevel(level string) string {
	switch level {
	case MotionSystem, MotionFull, MotionReduced, MotionOff:
		return level
	default:
		return DefaultMotionLevel
	}
}

// NormalizeActivityStyle maps unknown or empty values to the default.
func NormalizeActivityStyle(style string) string {
	if style == ActivityLoaders || (strings.HasPrefix(style, ActivityExtension) && len(style) > len(ActivityExtension)) {
		return style
	}
	return DefaultActivityStyle
}

// NormalizeNotchMode maps unknown or empty values to the default.
func NormalizeNotchMode(mode string) string {
	switch mode {
	case NotchAlways, NotchNotifications, NotchOff:
		return mode
	default:
		return DefaultNotchMode
	}
}

// NormalizeKeepAwakeMode maps unknown or empty values to the default.
func NormalizeKeepAwakeMode(mode string) string {
	switch mode {
	case KeepAwakeOff, KeepAwakeAgents, KeepAwakeAlways:
		return mode
	default:
		return DefaultKeepAwakeMode
	}
}

// Sidebar grouping: sessions under their projects, or one list by status or by recency.
const (
	SidebarGroupByProject = "project"
	SidebarGroupByStatus  = "status"
	SidebarGroupByRecent  = "recent"
	DefaultSidebarGroupBy = SidebarGroupByProject
)

// Sidebar layout: every project in one tree, or a project switcher rail beside
// the sessions of one project.
const (
	SidebarLayoutGrouped = "grouped"
	SidebarLayoutProject = "project"
	DefaultSidebarLayout = SidebarLayoutGrouped
)

// Project switcher rail width (one-project layout).
const (
	MinProjectRailWidth     = 56
	MaxProjectRailWidth     = 320
	DefaultProjectRailWidth = 56
)

// NormalizeSidebarGroupBy maps unknown or empty values to the default.
func NormalizeSidebarGroupBy(v string) string {
	switch v {
	case SidebarGroupByProject, SidebarGroupByStatus, SidebarGroupByRecent:
		return v
	default:
		return DefaultSidebarGroupBy
	}
}

// NormalizeSidebarLayout maps unknown or empty values to the default.
func NormalizeSidebarLayout(v string) string {
	switch v {
	case SidebarLayoutGrouped, SidebarLayoutProject:
		return v
	default:
		return DefaultSidebarLayout
	}
}

// ClampProjectRailWidth keeps the rail between its bounds; zero means default.
func ClampProjectRailWidth(width int) int {
	if width <= 0 {
		return DefaultProjectRailWidth
	}
	if width < MinProjectRailWidth {
		return MinProjectRailWidth
	}
	if width > MaxProjectRailWidth {
		return MaxProjectRailWidth
	}
	return width
}

// DefaultSidebarFooter is agent + settings. Nil in config means this default; empty hides the footer.
var DefaultSidebarFooter = []string{"agent", "settings"}

func ClampSidebarWidth(width int) int {
	if width < MinSidebarWidth {
		return MinSidebarWidth
	}
	if width > MaxSidebarWidth {
		return MaxSidebarWidth
	}
	return width
}

func BoolOr(p *bool, def bool) bool {
	if p == nil {
		return def
	}
	return *p
}

func NotifyAgentEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.NotifyAgent, true)
}

func NotifyCommandEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.NotifyCommand, true)
}

// OpenLinksInAppEnabled reports whether web links open in the built-in browser.
func OpenLinksInAppEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.OpenLinksInApp, true)
}

// ConfirmQuitWhileWorkingEnabled reports whether quitting asks first while agents are active.
func ConfirmQuitWhileWorkingEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.ConfirmQuitWhileWorking, true)
}

// MenuBarIconEnabled reports whether the macOS menu-bar icon is shown.
func MenuBarIconEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.MenuBarIcon, true)
}

// BotBubblesEnabled reports whether bots may float over other apps.
func BotBubblesEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.BotBubbles, true)
}

func ClampNotifyCommandMinSec(n int) int {
	if n <= 0 {
		return DefaultNotifyCommandMinSec
	}
	if n < MinNotifyCommandMinSec {
		return MinNotifyCommandMinSec
	}
	if n > MaxNotifyCommandMinSec {
		return MaxNotifyCommandMinSec
	}
	return n
}

func ClampUiZoom(zoom int) int {
	if zoom < MinUiZoom {
		zoom = MinUiZoom
	}
	if zoom > MaxUiZoom {
		zoom = MaxUiZoom
	}
	return ((zoom + UiZoomStep/2) / UiZoomStep) * UiZoomStep
}

type SplitNode struct {
	Type      string      `json:"type"` // "leaf" | "split"
	ID        string      `json:"id,omitempty"`
	SessionID string      `json:"sessionId,omitempty"`
	Tabs      []string    `json:"tabs,omitempty"`
	Direction string      `json:"direction,omitempty"` // "horizontal" | "vertical"
	Size      float64     `json:"size,omitempty"`
	Children  []SplitNode `json:"children,omitempty"`
}

// ChatChoices is a chat's mode, model and effort, kept so a restart carries
// on with them.
type ChatChoices struct {
	PermissionMode string `json:"permissionMode,omitempty"`
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	// AutoCompactWindow is how many tokens the conversation may reach before
	// the agent summarises it; 0 leaves it to the agent.
	AutoCompactWindow int `json:"autoCompactWindow,omitempty"`
}

// CommitMessageAgent is the agent that writes commit messages, and how.
type CommitMessageAgent struct {
	AdapterID string `json:"adapterId"`
	Model     string `json:"model,omitempty"`
	Effort    string `json:"effort,omitempty"`
}

// EarlierConversation is a conversation a session held with another agent
// before it was switched to the one it has now. The record stays with the
// agent that wrote it.
type EarlierConversation struct {
	AdapterID string `json:"adapterId"`
	ResumeID  string `json:"resumeId"`
	// AccountID is the account that held it ("own" for the CLI's own login),
	// so switching back to this agent keeps its account.
	AccountID string `json:"accountId,omitempty"`
	// Cwd is where it was held: the session may have moved since.
	Cwd string `json:"cwd,omitempty"`
	// FromModel is the model it was held with, and ToModel the one it was handed
	// to, for the divider after it.
	FromModel string `json:"fromModel,omitempty"`
	ToModel   string `json:"toModel,omitempty"`
}

type SessionMeta struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	ProjectID  string    `json:"projectId"` // "" or "home" = unbound
	Cwd        string    `json:"cwd"`
	Pinned     bool      `json:"pinned"`
	CreatedAt  time.Time `json:"createdAt,omitempty"`  // when the terminal was started
	NameLocked bool      `json:"nameLocked,omitempty"` // user renamed — skip auto title sync
	AutoTitled bool      `json:"autoTitled,omitempty"` // first-prompt / agent title already applied
	// AgentCLI / AgentSessionID are set while a CLI (codex, claude, …) is
	// running in this terminal so relaunch can resume instead of replaying TUI.
	AgentCLI       string `json:"agentCli,omitempty"`
	AgentSessionID string `json:"agentSessionId,omitempty"`
	// RewoundFrom holds the agent session ids this session moved off on rewind
	// (newest last), so a rewind can be undone until the user sends again.
	RewoundFrom []string `json:"rewoundFrom,omitempty"`
	// EarlierConversations is what was said before each in-place switch of
	// agent, oldest first. An agent's record only has its own part, so the
	// whole conversation is these and then AgentSessionID.
	EarlierConversations []EarlierConversation `json:"earlierConversations,omitempty"`
	// Chat is what the user chose for this session's chat; nil runs on the
	// agent's own defaults.
	Chat *ChatChoices `json:"chat,omitempty"`
	// Kind is "agent" or "terminal" (empty = terminal).
	Kind string `json:"kind,omitempty"`
	// View is "cli" or "chat" (empty = cli). Only meaningful for agent sessions.
	View string `json:"view,omitempty"`
	// AdapterID is the agentcli id this session was created under.
	AdapterID string `json:"adapterId,omitempty"`
	// AccountID is which of that agent's accounts it runs on; empty is the CLI's
	// own login.
	AccountID string `json:"accountId,omitempty"`
	// ParentSessionID is set when another session's agent spawned this one.
	ParentSessionID string `json:"parentSessionId,omitempty"`
	// CreatedBy is "agent" when spawned via the control plane; empty = user.
	CreatedBy string `json:"createdBy,omitempty"`
	// BotID marks a bot's own conversation session.
	BotID string `json:"botId,omitempty"`
	// BotRun is set on what a bot started in a project: the session itself, or
	// the lead of the team.
	BotRun *BotRun `json:"botRun,omitempty"`
	// ExtraArgs are optional CLI flags kept verbatim for relaunch.
	ExtraArgs string `json:"extraArgs,omitempty"`
	// Archived hides the session from the live rail until unarchived.
	Archived bool `json:"archived,omitempty"`
	// ArchivedAt is when the session was archived (zero if live).
	ArchivedAt time.Time `json:"archivedAt,omitempty"`
	// LastActiveAt is when the agent last did something in it (unix ms).
	// Opening or resuming a session doesn't move it.
	LastActiveAt int64 `json:"lastActiveAt,omitempty"`
	// SortOrder is the user's place for it among its project's sessions
	// (1 first). Zero: not placed yet, so it follows the placed ones.
	SortOrder int `json:"sortOrder,omitempty"`
	// ExtensionID is the app extension that started the session, if one did.
	ExtensionID string `json:"extensionId,omitempty"`
	// Background runs sit under their extension, not with the user's
	// sessions, and are archived once their turn is done.
	Background bool `json:"background,omitempty"`
	// Delegated is the work another session gave this one. Unset on any other
	// sub-session.
	Delegated *DelegatedTask `json:"delegated,omitempty"`
	// LimitResume is set while a chat's agent waits for its usage limit to
	// reset: the app carries the turn on then, unless the user does first.
	LimitResume *LimitResume `json:"limitResume,omitempty"`
	// Boosts is faster answers or ultracode, turned on for this chat alone.
	Boosts *ChatBoosts `json:"boosts,omitempty"`
	// NextAgent was picked to take the chat over with the next message.
	NextAgent *NextAgent `json:"nextAgent,omitempty"`
}

// BotRun says which bot started a session in a project, and who holds it.
type BotRun struct {
	BotID string `json:"botId"`
	// ReadOnly: the bot's to manage, and the user watches. Off once it was handed
	// to the user.
	ReadOnly bool `json:"readOnly"`
}

// NextAgent is an agent a chat goes to next, and what it was set up with.
type NextAgent struct {
	AdapterID      string      `json:"adapterId"`
	PermissionMode string      `json:"permissionMode,omitempty"`
	Model          string      `json:"model,omitempty"`
	Effort         string      `json:"effort,omitempty"`
	EffortSet      bool        `json:"effortSet,omitempty"`
	Boosts         *ChatBoosts `json:"boosts,omitempty"`
	// Brief is the hand-off, where the user wrote it themselves.
	Brief string `json:"brief,omitempty"`
}

// ChatBoosts is what a chat spends more on (see chat.Boosts).
type ChatBoosts struct {
	Speed     string `json:"speed,omitempty"`
	Ultracode bool   `json:"ultracode,omitempty"`
}

// DelegatedTask is work one session handed another, kept on the one that does it
// so what became of it can be shown wherever it was asked for.
type DelegatedTask struct {
	// By is the session that gave it, and is told what comes of it.
	By string `json:"by"`
	// Status is working | done | failed | stopped.
	Status    string `json:"status"`
	StartedAt int64  `json:"startedAt"`
	EndedAt   int64  `json:"endedAt,omitempty"`
	// Summary is how its result opens, or what went wrong.
	Summary string `json:"summary,omitempty"`
}

// LimitResume is when a usage limit resets.
type LimitResume struct {
	// At is in epoch milliseconds.
	At int64 `json:"at"`
	// ItemID is the notice in the chat that said so.
	ItemID string `json:"itemId,omitempty"`
}

// BotMeta is a standing agent with a role (see internal/bots).
type BotMeta struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Purpose    string `json:"purpose"`
	Soul       string `json:"soul"`
	AdapterID  string `json:"adapterId"`
	Icon       string `json:"icon,omitempty"`
	Color      string `json:"color"`
	SessionID  string `json:"sessionId"`
	ShowBubble *bool  `json:"showBubble,omitempty"`
	BubbleX    *int   `json:"bubbleX,omitempty"`
	BubbleY    *int   `json:"bubbleY,omitempty"`
	// BubbleDisplay is the display its face was last put on, and BubblePlaces
	// where it was left on each one, by display id.
	BubbleDisplay      string                 `json:"bubbleDisplay,omitempty"`
	BubblePlaces       map[string]BubblePlace `json:"bubblePlaces,omitempty"`
	WorktreeIDs        []string               `json:"worktreeIds,omitempty"`
	FollowedSessionIDs []string               `json:"followedSessionIds,omitempty"`
	Expression         *BotExpression         `json:"expression,omitempty"`
	// Unread is how many of its latest replies haven't been on screen yet.
	Unread    int       `json:"unread,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

// BubblePlace is where a bot's face was left on a display.
type BubblePlace struct {
	X int `json:"x"`
	Y int `json:"y"`
}

// BotExpression is a temporary face a bot puts on.
type BotExpression struct {
	Mood  string `json:"mood"`
	Until int64  `json:"until"`
}

// BotJobMeta is one unit of work a bot dispatched to a worker session. The
// worker runs in the bot's work folder whatever the job is about.
type BotJobMeta struct {
	ID    string `json:"id"`
	BotID string `json:"botId"`
	Title string `json:"title"`
	Brief string `json:"brief"`
	// ProjectID is the project it is about, Home for none.
	ProjectID string    `json:"projectId"`
	SessionID string    `json:"sessionId,omitempty"`
	Status    string    `json:"status"`
	Question  string    `json:"question,omitempty"`
	Result    string    `json:"result,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	StartedAt int64     `json:"startedAt,omitempty"`
	EndedAt   int64     `json:"endedAt,omitempty"`
	// Cwd is the worktree of the project it is about; empty is the project itself.
	Cwd string `json:"cwd,omitempty"`
	// Batch is the bot's turn that sent it out. Jobs of one turn are reported
	// together.
	Batch string `json:"batch,omitempty"`
	// RestoredAt is when it was last brought back from the archive.
	RestoredAt int64 `json:"restoredAt,omitempty"`
}

// ArchivedBotJobMeta is an ended job put away. It carries its worker's session
// with it, so it comes back whole even when the worktree it ran in is gone.
type ArchivedBotJobMeta struct {
	BotJobMeta
	ArchivedAt int64        `json:"archivedAt"`
	Session    *SessionMeta `json:"session,omitempty"`
}

// OrchestratorMeta is one multi-agent orchestrator (lead + members).
type OrchestratorMeta struct {
	ID            string    `json:"id"`
	Title         string    `json:"title"`
	Brief         string    `json:"brief,omitempty"`
	Plan          string    `json:"plan,omitempty"`
	ProjectID     string    `json:"projectId,omitempty"`
	LeadSessionID string    `json:"leadSessionId,omitempty"`
	Status        string    `json:"status,omitempty"`       // active | paused | awaiting-approval | done | archived | cancelled
	ApprovalMode  string    `json:"approvalMode,omitempty"` // autonomous | gated
	RoleIDs       []string  `json:"roleIds,omitempty"`
	CreatedAt     time.Time `json:"createdAt,omitempty"`
	EndedAt       int64     `json:"endedAt,omitempty"`
	Summary       string    `json:"summary,omitempty"`
	// EndedReason says why a cancelled orchestrator stopped.
	EndedReason string `json:"endedReason,omitempty"`
	// ArchivedAt moves the orchestrator off the live list (0 = not archived).
	ArchivedAt int64 `json:"archivedAt,omitempty"`
	// Cwd is the worktree the orchestrator works in; empty is the project's own folder.
	Cwd string `json:"cwd,omitempty"`
	// The agent, model and effort the orchestrator's sessions start on.
	AdapterID string `json:"adapterId,omitempty"`
	Model     string `json:"model,omitempty"`
	Effort    string `json:"effort,omitempty"`
}

// OrchestratorMemberMeta links a session to an orchestrator with a role and live state.
type OrchestratorMemberMeta struct {
	OrchestratorID string `json:"orchestratorId,omitempty"`
	SessionID      string `json:"sessionId"`
	Role           string `json:"role"` // lead | planner | builder | …
	RoleID         string `json:"roleId,omitempty"`
	Name           string `json:"name,omitempty"`
	Charter        string `json:"charter,omitempty"`
	ReportsTo      string `json:"reportsTo,omitempty"`
	Writes         bool   `json:"writes,omitempty"`
	AdapterID      string `json:"adapterId,omitempty"`
	State          string `json:"state,omitempty"` // active | waiting | done | dismissed | blocked
	// Skills the member's role required at hire, and those it was seen using.
	SkillsRequired []string `json:"skillsRequired,omitempty"`
	SkillsSeen     []string `json:"skillsSeen,omitempty"`
	HiredAt        int64    `json:"hiredAt,omitempty"`
	DismissedAt    int64    `json:"dismissedAt,omitempty"`
	// LegacyTaskID accepts pre-rename taskMembers[].taskId on load only.
	LegacyTaskID string `json:"taskId,omitempty"`
}

// OrchestratorGateMeta is a human checkpoint while a gated orchestrator is waiting.
type OrchestratorGateMeta struct {
	ID             string `json:"id"`
	OrchestratorID string `json:"orchestratorId"`
	SessionID      string `json:"sessionId,omitempty"`
	Checkpoint     string `json:"checkpoint"`
	Summary        string `json:"summary"`
	At             int64  `json:"at"`
	Decision       string `json:"decision,omitempty"` // approved | rejected
	Note           string `json:"note,omitempty"`
	DecidedAt      int64  `json:"decidedAt,omitempty"`
}

// OrchestratorRoleMeta is one entry in the global team roles library.
type OrchestratorRoleMeta struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Label        string `json:"label"`
	Description  string `json:"description"`
	SystemPrompt string `json:"systemPrompt"`
	Writes       bool   `json:"writes"`
	BuiltIn      bool   `json:"builtIn,omitempty"`
	Enabled      bool   `json:"enabled"`
}

// MachineMeta is another computer of the user's, reached over their own ssh.
type MachineMeta struct {
	// ID is made from the name it was added under and never changes: the names
	// of what is on the machine are built on it.
	ID   string `json:"id"`
	Name string `json:"name"`
	// Address is a host from the user's SSH config, or user@host[:port].
	Address string    `json:"address"`
	AddedAt time.Time `json:"addedAt,omitempty"`
	// Off keeps the app from connecting to it by itself.
	Off bool `json:"off,omitempty"`
	// Manual has the app wait to be told, at each launch, before connecting.
	Manual bool `json:"manual,omitempty"`
	// Hidden keeps it out of the sidebar. It stays connected, and what runs there
	// goes on.
	Hidden bool `json:"hidden,omitempty"`
	// Ports are the ones on it that are open here too while it is connected.
	Ports []MachinePort `json:"ports,omitempty"`
}

// MachinePort is a port on a machine, and the one here that leads to it.
type MachinePort struct {
	Port  int `json:"port"`
	Local int `json:"local"`
}

type ProjectMeta struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Path    string    `json:"path"`
	AddedAt time.Time `json:"addedAt,omitempty"` // when the project was added
	// Color is a #RRGGBB accent for the sidebar rail. Empty uses a mute default.
	Color string `json:"color,omitempty"`
	// GroupID places the project under a named sidebar group. Empty = ungrouped.
	GroupID string `json:"groupId,omitempty"`
	// WorktreeSetup runs in a new worktree after create (install, build, …).
	WorktreeSetup string `json:"worktreeSetup,omitempty"`
	// WorktreeCleanup runs before a worktree is removed.
	WorktreeCleanup string `json:"worktreeCleanup,omitempty"`
	// WorktreeShared is a newline-separated list of ignored paths to symlink
	// from the main checkout into each new worktree (e.g. node_modules).
	WorktreeShared string `json:"worktreeShared,omitempty"`
	// PackageManager overrides the one the project's lock files imply for
	// its scripts. Empty uses the detected one.
	PackageManager string `json:"packageManager,omitempty"`
	// CustomScripts are the user's own, beside the ones its files hold.
	CustomScripts []CustomScript `json:"customScripts,omitempty"`
}

// CustomScript is a command the user saved for a project and its worktrees.
type CustomScript struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Command string `json:"command"`
}

// ProjectGroup is a calm sidebar bucket for related projects.
type ProjectGroup struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt,omitempty"`
}

type LayoutStore map[string]SplitNode // keyed by project id or "home"

// KeyChord is a single keyboard shortcut chord (mirrors frontend KeyChord).
type KeyChord struct {
	Key        string   `json:"key"`
	Codes      []string `json:"codes,omitempty"`
	MetaOrCtrl bool     `json:"metaOrCtrl,omitempty"`
	CtrlOnly   bool     `json:"ctrlOnly,omitempty"`
	Shift      bool     `json:"shift,omitempty"`
	Alt        bool     `json:"alt,omitempty"`
}

// KeybindingOverrides maps shortcut id → override chords (defaults live in the app).
type KeybindingOverrides map[string][]KeyChord

type AppConfig struct {
	// DataVersion is how many of the migrations this config has been through.
	DataVersion int `json:"dataVersion,omitempty"`

	// Machines are the user's other computers that sessions can run on.
	Machines []MachineMeta `json:"machines,omitempty"`
	// OpenToMachines lets the user's other computers use this one. Unset is on.
	OpenToMachines *bool `json:"openToMachines,omitempty"`

	Projects []ProjectMeta  `json:"projects"`
	Groups   []ProjectGroup `json:"groups,omitempty"`
	// ActiveGroupID is the last focused project group (optional).
	ActiveGroupID string        `json:"activeGroupId,omitempty"`
	Sessions      []SessionMeta `json:"sessions"`
	Layouts       LayoutStore   `json:"layouts"`
	ActiveScope   string        `json:"activeScope"`
	Theme         string        `json:"theme"` // system | dark | modern-dark | light
	Shell         string        `json:"shell"`
	FontSize      int           `json:"fontSize"`
	// DefaultIDE is an editor id (cursor, vscode, …). Empty = first installed.
	DefaultIDE string `json:"defaultIDE,omitempty"`
	// UI chrome (sidebar / zoom) — app-level, not browser storage.
	SidebarOpen       *bool           `json:"sidebarOpen,omitempty"`
	SidebarWidth      int             `json:"sidebarWidth,omitempty"`
	UiZoom            int             `json:"uiZoom,omitempty"`
	CollapsedProjects map[string]bool `json:"collapsedProjects,omitempty"`
	// SidebarFooter is enabled footer icon ids. nil = defaults; empty = hide footer.
	SidebarFooter []string `json:"sidebarFooter"`
	// SidebarGroupBy is project | status | recent. Empty = project.
	SidebarGroupBy string `json:"sidebarGroupBy,omitempty"`
	// SidebarLayout is grouped | project. Empty = grouped.
	SidebarLayout string `json:"sidebarLayout,omitempty"`
	// ProjectRailWidth is the one-project layout's switcher width in px. 0 = default.
	ProjectRailWidth int `json:"projectRailWidth,omitempty"`
	// BarLayout is how the user arranged the title and bottom bars. Nil = as they come.
	BarLayout *BarLayout `json:"barLayout,omitempty"`
	// AgentCLIs maps connected CLI plugin id → qterm plugin version at connect/update time.
	// Compared to the app's current plugin version to detect stale installs.
	AgentCLIs map[string]string `json:"agentCLIs,omitempty"`
	// DisabledProviders maps provider id → true when the user switched it off in Settings.
	DisabledProviders map[string]bool `json:"disabledProviders,omitempty"`
	// AgentAccounts are the accounts agents are signed in to besides their own
	// login, and ActiveAccounts the one each agent's new sessions run on.
	AgentAccounts  []AgentAccount    `json:"agentAccounts,omitempty"`
	ActiveAccounts map[string]string `json:"activeAccounts,omitempty"`
	// Keybindings stores only user overrides of keyboard shortcuts.
	Keybindings KeybindingOverrides `json:"keybindings,omitempty"`
	// Snippets are reusable commands inserted into the focused terminal.
	Snippets []Snippet `json:"snippets,omitempty"`
	// SkippedAppUpdate is no longer asked for. Kept to tell a config that was in
	// use before setup was recorded (see setup.go).
	SkippedAppUpdate string `json:"skippedAppUpdate,omitempty"`
	// LastLaunchedAppVersion is the normalized version from the previous successful start.
	LastLaunchedAppVersion string `json:"lastLaunchedAppVersion,omitempty"`
	// InstallUpdatesWhenIdle: nil means DefaultInstallUpdatesWhenIdle.
	InstallUpdatesWhenIdle *bool `json:"installUpdatesWhenIdle,omitempty"`
	// IdleUpdateTried is the version last installed without being asked. Still
	// on an older one, it didn't take, and isn't tried that way again.
	IdleUpdateTried string `json:"idleUpdateTried,omitempty"`
	// PendingUpdateFrom is the version we upgraded from, until the UI shows the installed toast.
	PendingUpdateFrom string `json:"pendingUpdateFrom,omitempty"`
	// SetupComplete is true after first-run setup (or skipped). Fresh installs stay false.
	SetupComplete bool `json:"setupComplete,omitempty"`
	// NotifyAgent: nil means on. Alert + dock badge when an agent needs input or finishes in the background.
	NotifyAgent *bool `json:"notifyAgent,omitempty"`
	// NotifyCommand: nil means on. Banner when a long command finishes while Qterm is in the background.
	NotifyCommand *bool `json:"notifyCommand,omitempty"`
	// NotifyCommandMinSec is the minimum runtime before a finished command notifies. 0 means default.
	NotifyCommandMinSec int `json:"notifyCommandMinSec,omitempty"`
	// GlobalHotkey shows or hides the window from any app. Nil means Control+`.
	GlobalHotkey *KeyChord `json:"globalHotkey,omitempty"`
	// GlobalHotkeyDisabled turns that shortcut off.
	GlobalHotkeyDisabled bool `json:"globalHotkeyDisabled,omitempty"`
	// QuickEntryHotkey opens the floating prompt from any app. Nil means Option+Space.
	QuickEntryHotkey *KeyChord `json:"quickEntryHotkey,omitempty"`
	// QuickEntryHotkeyDisabled turns off the system-wide Quick Entry chord.
	QuickEntryHotkeyDisabled bool `json:"quickEntryHotkeyDisabled,omitempty"`
	// BotsHotkey opens the list of bots from any app. Nil means Option+Shift+B.
	BotsHotkey *KeyChord `json:"botsHotkey,omitempty"`
	// BotsHotkeyDisabled turns that shortcut off.
	BotsHotkeyDisabled bool `json:"botsHotkeyDisabled,omitempty"`
	// ZenMode hides chrome (sidebar, top/bottom bars) for a focus layout.
	ZenMode bool `json:"zenMode,omitempty"`
	// ChatDefaults is the mode, model and effort last chosen for each agent, by
	// adapter id: what its next chats start with.
	ChatDefaults map[string]ChatChoices `json:"chatDefaults,omitempty"`
	// AutoCompactWindows is where each agent's next chats start: the size last
	// chosen for one, by adapter id.
	AutoCompactWindows map[string]int `json:"autoCompactWindows,omitempty"`
	// ComposerGlow lights the chat box while the agent works. Nil means
	// DefaultComposerGlow.
	ComposerGlow *bool `json:"composerGlow,omitempty"`
	// ShowLiveUsage shows live provider limits in the title bar. Nil means
	// DefaultShowLiveUsage.
	ShowLiveUsage *bool `json:"showLiveUsage,omitempty"`
	// CommitMessages is what writes them. Nil is the default agent, on a quick
	// model of its own.
	CommitMessages *CommitMessageAgent `json:"commitMessages,omitempty"`
	// WorktreeCleanup is which worktrees go by themselves. Nil is none.
	WorktreeCleanup *WorktreeCleanup `json:"worktreeCleanup,omitempty"`
	// WorktreeCleanupLast is the last time any did.
	WorktreeCleanupLast *WorktreeCleanupRun `json:"worktreeCleanupLast,omitempty"`
	// DefaultSessionView is "cli" or "chat" for new agent sessions. Empty = chat.
	DefaultSessionView string `json:"defaultSessionView,omitempty"`
	// Bots are standing agents; BotJobs are workers they dispatched.
	Bots    []BotMeta    `json:"bots,omitempty"`
	BotJobs []BotJobMeta `json:"botJobs,omitempty"`
	// PutAwayBots are bots hidden until they need the user.
	PutAwayBots []string `json:"putAwayBots,omitempty"`
	// ArchivedBotJobs are ended jobs put away, newest first.
	ArchivedBotJobs []ArchivedBotJobMeta `json:"archivedBotJobs,omitempty"`
	// BotChatWidth / BotChatHeight are the size the user dragged the bot
	// chat popover to. Zero means the default.
	BotChatWidth  int `json:"botChatWidth,omitempty"`
	BotChatHeight int `json:"botChatHeight,omitempty"`
	// Orchestrators / OrchestratorMembers are multi-agent orchestration groups.
	Orchestrators       []OrchestratorMeta       `json:"orchestrators,omitempty"`
	OrchestratorMembers []OrchestratorMemberMeta `json:"orchestratorMembers,omitempty"`
	// OrchestratorGates are human approval checkpoints for gated orchestrators.
	OrchestratorGates []OrchestratorGateMeta `json:"orchestratorGates,omitempty"`
	// OrchestratorRoles is the global roles library (seeded with built-ins on load).
	OrchestratorRoles []OrchestratorRoleMeta `json:"orchestratorRoles,omitempty"`
	// OrchestratorRolesOff are the roles the user leaves out of a project's orchestrators, by
	// project id: a new orchestrator there starts without them picked.
	OrchestratorRolesOff map[string][]string `json:"orchestratorRolesOff,omitempty"`
	// DefaultAdapterID is the preferred agent CLI id for new bots/orchestrators when unset.
	DefaultAdapterID string `json:"defaultAdapterId,omitempty"`
	// ExtensionsPaused holds every app extension off, whichever are on.
	ExtensionsPaused bool `json:"extensionsPaused,omitempty"`
	// AppExtensions stores enable/grant records for installed app extensions.
	AppExtensions []AppExtensionRecord `json:"appExtensions,omitempty"`
	// Schedules are prompts the app sends to agent sessions at set times.
	Schedules []ScheduleMeta `json:"schedules,omitempty"`
	// AgentInstructions are standing notes added to new agent sessions.
	AgentInstructions *AgentInstructions `json:"agentInstructions,omitempty"`
	// ComputerUse: nil/false means off. Agents may drive other apps when on (macOS helper).
	ComputerUse *bool `json:"computerUse,omitempty"`
	// OpenLinksInApp: nil means on. Web links in chat and terminals open in
	// the built-in browser; off sends them to the system browser.
	OpenLinksInApp *bool `json:"openLinksInApp,omitempty"`
	// ConfirmQuitWhileWorking: nil means on. Ask before quitting when agents are mid-turn.
	ConfirmQuitWhileWorking *bool `json:"confirmQuitWhileWorking,omitempty"`
	// ResumeAfterLimit carries every chat on by itself when the usage limit that
	// stopped it resets. Off, only what agents, bots and schedules started does.
	ResumeAfterLimit bool `json:"resumeAfterLimit,omitempty"`
	// MenuBarIcon: nil means on. Show live agent activity in the menu bar.
	MenuBarIcon *bool `json:"menuBarIcon,omitempty"`
	// NotchMode is always | notifications | off. Empty means DefaultNotchMode.
	NotchMode string `json:"notchMode,omitempty"`
	// BotBubbles: nil means on. Off hides every bot's floating face, whatever
	// each bot's own choice is.
	BotBubbles *bool `json:"botBubbles,omitempty"`
	// ReleaseChannel is "stable" (default) or "pre" for pre-release update checks.
	ReleaseChannel string `json:"releaseChannel,omitempty"`
	// AgentUpdates are the choices for keeping agent CLIs current.
	AgentUpdates *AgentUpdates `json:"agentUpdates,omitempty"`
	// MotionLevel is system | full | reduced | off. Empty = DefaultMotionLevel.
	MotionLevel string `json:"motionLevel,omitempty"`
	// ActivityStyle is orbs | loaders | extension:<id>. Empty = DefaultActivityStyle.
	ActivityStyle string `json:"activityStyle,omitempty"`
	// KeepAwakeMode is off | agents | always. Empty means DefaultKeepAwakeMode.
	KeepAwakeMode string `json:"keepAwakeMode,omitempty"`
	// KeepAwakeLid also blocks lid-closed sleep while keep awake holds.
	KeepAwakeLid bool `json:"keepAwakeLid,omitempty"`

	// LegacyTasks accepts pre-rename "tasks" on load; cleared before save.
	LegacyTasks []OrchestratorMeta `json:"tasks,omitempty"`
	// LegacyTaskMembers accepts pre-rename "taskMembers" on load; cleared before save.
	LegacyTaskMembers []OrchestratorMemberMeta `json:"taskMembers,omitempty"`
}

// AgentInstructions are standing notes for every agent and for one agent.
type AgentInstructions struct {
	Shared  string            `json:"shared,omitempty"`
	ByAgent map[string]string `json:"byAgent,omitempty"`
}

// ScheduleMeta is one of them (mirrors internal/schedules.Schedule).
type ScheduleMeta struct {
	ID          string            `json:"id"`
	ProjectID   string            `json:"projectId"`
	Name        string            `json:"name"`
	Prompt      string            `json:"prompt"`
	Timing      ScheduleTiming    `json:"timing"`
	AdapterID   string            `json:"adapterId,omitempty"`
	SessionMode string            `json:"sessionMode"`
	SessionID   string            `json:"sessionId,omitempty"`
	Notify      string            `json:"notify"`
	Enabled     bool              `json:"enabled"`
	NextRunAt   int64             `json:"nextRunAt"`
	LastRunAt   int64             `json:"lastRunAt,omitempty"`
	ExpiresAt   *int64            `json:"expiresAt"`
	CreatedAt   int64             `json:"createdAt"`
	CreatedBy   string            `json:"createdBy,omitempty"`
	Runs        []ScheduleRunMeta `json:"runs"`
	RunCount    int               `json:"runCount,omitempty"`
	Chat        *ScheduleChat     `json:"chat,omitempty"`
	ArchivedAt  int64             `json:"archivedAt,omitempty"`
}

// ScheduleChat is the model, effort and mode a run's chat uses.
type ScheduleChat struct {
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	PermissionMode string `json:"permissionMode,omitempty"`
}

// ScheduleTiming is when one runs: an interval, five-field cron or one moment.
type ScheduleTiming struct {
	Kind         string `json:"kind"`
	EveryMinutes int    `json:"everyMinutes,omitempty"`
	Expr         string `json:"expr,omitempty"`
	At           int64  `json:"at,omitempty"`
}

// ScheduleRunMeta is one past run.
type ScheduleRunMeta struct {
	ID           string `json:"id"`
	ScheduledFor int64  `json:"scheduledFor"`
	StartedAt    int64  `json:"startedAt"`
	EndedAt      int64  `json:"endedAt,omitempty"`
	Status       string `json:"status"`
	Trigger      string `json:"trigger"`
	SessionID    string `json:"sessionId,omitempty"`
	Summary      string `json:"summary,omitempty"`
	Error        string `json:"error,omitempty"`
}

// AppExtensionSource is where an installed extension lives.
type AppExtensionSource struct {
	Kind     string `json:"kind"` // builtin | catalog | user | link | zip | folder | url
	Location string `json:"location"`
	Sha      string `json:"sha,omitempty"` // catalog: the folder's tree sha
}

// AppExtensionRecord is persisted enable/grant state for one extension.
type AppExtensionRecord struct {
	ID                string             `json:"id"`
	Enabled           bool               `json:"enabled"`
	Source            AppExtensionSource `json:"source"`
	InstalledAt       int64              `json:"installedAt"`
	Granted           []string           `json:"granted"`
	BackgroundGranted bool               `json:"backgroundGranted"`
	AutoUpdate        *bool              `json:"autoUpdate,omitempty"`
}

// UIPrefs is the subset of config written by the frontend chrome (sidebar/zoom/collapse).
type UIPrefs struct {
	SidebarOpen       bool            `json:"sidebarOpen"`
	SidebarWidth      int             `json:"sidebarWidth"`
	UiZoom            int             `json:"uiZoom"`
	CollapsedProjects map[string]bool `json:"collapsedProjects"`
	SidebarFooter     []string        `json:"sidebarFooter"`
	ZenMode           bool            `json:"zenMode"`
	SidebarGroupBy    string          `json:"sidebarGroupBy"`
	SidebarLayout     string          `json:"sidebarLayout"`
	ProjectRailWidth  int             `json:"projectRailWidth"`
}
