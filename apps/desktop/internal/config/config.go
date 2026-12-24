package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"qterm/internal/appmode"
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

	// Motion levels: full animation, reduced (shorter, slower), or off.
	MotionFull    = "full"
	MotionReduced = "reduced"
	MotionOff     = "off"
	// DefaultMotionLevel is what an empty MotionLevel means.
	DefaultMotionLevel = MotionFull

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
)

// NormalizeMotionLevel maps unknown or empty values to the default.
func NormalizeMotionLevel(level string) string {
	switch level {
	case MotionFull, MotionReduced, MotionOff:
		return level
	default:
		return DefaultMotionLevel
	}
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

// EarlierConversation is a conversation a session held with another agent
// before it was switched to the one it has now. The record stays with the
// agent that wrote it.
type EarlierConversation struct {
	AdapterID string `json:"adapterId"`
	ResumeID  string `json:"resumeId"`
	// Cwd is where it was held: the session may have moved since.
	Cwd string `json:"cwd,omitempty"`
	// ToModel is the model it was handed to, for the divider after it.
	ToModel string `json:"toModel,omitempty"`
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
	// ParentSessionID is set when another session's agent spawned this one.
	ParentSessionID string `json:"parentSessionId,omitempty"`
	// CreatedBy is "agent" when spawned via the control plane; empty = user.
	CreatedBy string `json:"createdBy,omitempty"`
	// BotID marks a bot's own conversation session.
	BotID string `json:"botId,omitempty"`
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
}

// BotMeta is a standing agent with a role (see internal/bots).
type BotMeta struct {
	ID                 string         `json:"id"`
	Name               string         `json:"name"`
	Purpose            string         `json:"purpose"`
	Soul               string         `json:"soul"`
	AdapterID          string         `json:"adapterId"`
	Icon               string         `json:"icon,omitempty"`
	Color              string         `json:"color"`
	SessionID          string         `json:"sessionId"`
	ShowBubble         *bool          `json:"showBubble,omitempty"`
	BubbleX            *int           `json:"bubbleX,omitempty"`
	BubbleY            *int           `json:"bubbleY,omitempty"`
	WorktreeIDs        []string       `json:"worktreeIds,omitempty"`
	FollowedSessionIDs []string       `json:"followedSessionIds,omitempty"`
	LastPromptAt       int64          `json:"lastPromptAt,omitempty"`
	Expression         *BotExpression `json:"expression,omitempty"`
	CreatedAt          time.Time      `json:"createdAt"`
}

// BotExpression is a temporary face a bot puts on.
type BotExpression struct {
	Mood  string `json:"mood"`
	Until int64  `json:"until"`
}

// BotJobMeta is one unit of work a bot dispatched to a worker session.
type BotJobMeta struct {
	ID        string    `json:"id"`
	BotID     string    `json:"botId"`
	Title     string    `json:"title"`
	Brief     string    `json:"brief"`
	ProjectID string    `json:"projectId"`
	SessionID string    `json:"sessionId,omitempty"`
	Status    string    `json:"status"`
	Question  string    `json:"question,omitempty"`
	Result    string    `json:"result,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	StartedAt int64     `json:"startedAt,omitempty"`
	EndedAt   int64     `json:"endedAt,omitempty"`
	// Cwd is the worktree the worker runs in; empty is the project itself.
	Cwd string `json:"cwd,omitempty"`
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
	// Keybindings stores only user overrides of keyboard shortcuts.
	Keybindings KeybindingOverrides `json:"keybindings,omitempty"`
	// Snippets are reusable commands inserted into the focused terminal.
	Snippets []Snippet `json:"snippets,omitempty"`
	// SkippedAppUpdate is a normalized version the user dismissed (no launch prompt).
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
	// AppExtensions stores enable/grant records for installed app extensions.
	AppExtensions []AppExtensionRecord `json:"appExtensions,omitempty"`
	// Automations are scheduled prompts the app delivers to agent sessions.
	Automations []AutomationMeta `json:"automations,omitempty"`
	// AgentInstructions are standing notes added to new agent sessions.
	AgentInstructions *AgentInstructions `json:"agentInstructions,omitempty"`
	// ComputerUse: nil/false means off. Agents may drive other apps when on (macOS helper).
	ComputerUse *bool `json:"computerUse,omitempty"`
	// OpenLinksInApp: nil means on. Web links in chat and terminals open in
	// the built-in browser; off sends them to the system browser.
	OpenLinksInApp *bool `json:"openLinksInApp,omitempty"`
	// ConfirmQuitWhileWorking: nil means on. Ask before quitting when agents are mid-turn.
	ConfirmQuitWhileWorking *bool `json:"confirmQuitWhileWorking,omitempty"`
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
	// MotionLevel is full | reduced | off. Empty = DefaultMotionLevel.
	MotionLevel string `json:"motionLevel,omitempty"`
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

// AutomationMeta is one scheduled prompt (mirrors internal/automations.Automation).
type AutomationMeta struct {
	ID          string              `json:"id"`
	ProjectID   string              `json:"projectId"`
	Name        string              `json:"name"`
	Prompt      string              `json:"prompt"`
	Schedule    AutomationSchedule  `json:"schedule"`
	AdapterID   string              `json:"adapterId,omitempty"`
	SessionMode string              `json:"sessionMode"`
	SessionID   string              `json:"sessionId,omitempty"`
	Notify      string              `json:"notify"`
	Enabled     bool                `json:"enabled"`
	NextRunAt   int64               `json:"nextRunAt"`
	LastRunAt   int64               `json:"lastRunAt,omitempty"`
	ExpiresAt   *int64              `json:"expiresAt"`
	CreatedAt   int64               `json:"createdAt"`
	CreatedBy   string              `json:"createdBy,omitempty"`
	Runs        []AutomationRunMeta `json:"runs"`
	RunCount    int                 `json:"runCount,omitempty"`
	Chat        *AutomationChat     `json:"chat,omitempty"`
	ArchivedAt  int64               `json:"archivedAt,omitempty"`
}

// AutomationChat is the model, effort and mode a run's chat uses.
type AutomationChat struct {
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
	PermissionMode string `json:"permissionMode,omitempty"`
}

// AutomationSchedule is interval or five-field cron.
type AutomationSchedule struct {
	Kind         string `json:"kind"`
	EveryMinutes int    `json:"everyMinutes,omitempty"`
	Expr         string `json:"expr,omitempty"`
}

// AutomationRunMeta is one past run.
type AutomationRunMeta struct {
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

type Store struct {
	mu      sync.RWMutex
	path    string
	cfg     AppConfig
	saveCh  chan struct{}
	stopped bool
	// onUpdate runs after every Update, outside the lock.
	onUpdate func()
}

func DefaultConfig() AppConfig {
	open := true
	return AppConfig{
		Projects:          []ProjectMeta{},
		Sessions:          []SessionMeta{},
		Layouts:           LayoutStore{},
		ActiveScope:       DefaultScope,
		Theme:             DefaultTheme,
		Shell:             "",
		FontSize:          DefaultFontSize,
		DefaultIDE:        DefaultIDE,
		SidebarOpen:       &open,
		SidebarWidth:      DefaultSidebarWidth,
		UiZoom:            DefaultUiZoom,
		CollapsedProjects: map[string]bool{},
		AgentCLIs:         map[string]string{},
		DisabledProviders: map[string]bool{},
	}
}

// NewTestStore builds an isolated config store at path for unit tests.
func NewTestStore(path string) *Store {
	s := &Store{
		path:   path,
		cfg:    DefaultConfig(),
		saveCh: make(chan struct{}, 1),
	}
	go s.persistLoop()
	return s
}

// DataDir is where the app keeps its own files, created if missing.
// Prod: ~/Library/Application Support/q-term. Dev has its own, so a dev build
// never touches real sessions.
func DataDir() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	base := filepath.Join(dir, appmode.DataDir)
	if err := os.MkdirAll(base, 0o755); err != nil {
		return "", err
	}
	return base, nil
}

func NewStore() (*Store, error) {
	base, err := DataDir()
	if err != nil {
		return nil, err
	}
	path := filepath.Join(base, "config.json")
	s := &Store{
		path:   path,
		cfg:    DefaultConfig(),
		saveCh: make(chan struct{}, 1),
	}
	_ = s.Load()
	// Persist migrations (legacy quick/home → _default) if any.
	_ = s.SaveNow()
	go s.persistLoop()
	return s, nil
}

func (s *Store) Path() string {
	return s.path
}

func (s *Store) DataDir() string {
	return filepath.Dir(s.path)
}

func (s *Store) HooksDir() string {
	dir := filepath.Join(s.DataDir(), "hooks")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func (s *Store) Load() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var cfg AppConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		return err
	}
	if cfg.Layouts == nil {
		cfg.Layouts = LayoutStore{}
	}
	if cfg.Theme == "" {
		cfg.Theme = DefaultTheme
	}
	if cfg.FontSize == 0 {
		cfg.FontSize = DefaultFontSize
	}
	if cfg.ActiveScope == "" {
		cfg.ActiveScope = DefaultScope
	}
	if cfg.SidebarWidth <= 0 {
		cfg.SidebarWidth = DefaultSidebarWidth
	}
	if cfg.UiZoom <= 0 {
		cfg.UiZoom = DefaultUiZoom
	}
	if cfg.SidebarOpen == nil {
		open := true
		cfg.SidebarOpen = &open
	}
	if cfg.CollapsedProjects == nil {
		cfg.CollapsedProjects = map[string]bool{}
	}
	// Migrate legacy "quick"/"home" unbound ids to empty projectId.
	for i := range cfg.Sessions {
		if cfg.Sessions[i].ProjectID == "quick" || cfg.Sessions[i].ProjectID == "home" {
			cfg.Sessions[i].ProjectID = ""
		}
	}
	if layout, ok := cfg.Layouts["quick"]; ok {
		cfg.Layouts[DefaultScope] = layout
		delete(cfg.Layouts, "quick")
	}
	if layout, ok := cfg.Layouts["home"]; ok {
		if _, exists := cfg.Layouts[DefaultScope]; !exists {
			cfg.Layouts[DefaultScope] = layout
		}
		delete(cfg.Layouts, "home")
	}
	if cfg.ActiveScope == "quick" || cfg.ActiveScope == "home" {
		cfg.ActiveScope = DefaultScope
	}
	if cfg.Sessions == nil {
		cfg.Sessions = []SessionMeta{}
	}
	if cfg.Projects == nil {
		cfg.Projects = []ProjectMeta{}
	}
	if cfg.Groups == nil {
		cfg.Groups = []ProjectGroup{}
	}
	if cfg.AgentCLIs == nil {
		cfg.AgentCLIs = map[string]string{}
	}
	if cfg.DisabledProviders == nil {
		cfg.DisabledProviders = map[string]bool{}
	}
	cfg.Snippets = SanitizeSnippets(cfg.Snippets)
	if cfg.hasPriorUse() {
		cfg.SetupComplete = true
	}
	normalizeOrchestrators(&cfg)
	s.cfg = cfg
	return nil
}

func normalizeOrchestrators(cfg *AppConfig) {
	if len(cfg.Orchestrators) == 0 && len(cfg.LegacyTasks) > 0 {
		cfg.Orchestrators = append([]OrchestratorMeta(nil), cfg.LegacyTasks...)
	}
	if len(cfg.OrchestratorMembers) == 0 && len(cfg.LegacyTaskMembers) > 0 {
		cfg.OrchestratorMembers = append([]OrchestratorMemberMeta(nil), cfg.LegacyTaskMembers...)
	}
	for i := range cfg.OrchestratorMembers {
		if cfg.OrchestratorMembers[i].OrchestratorID == "" && cfg.OrchestratorMembers[i].LegacyTaskID != "" {
			cfg.OrchestratorMembers[i].OrchestratorID = cfg.OrchestratorMembers[i].LegacyTaskID
		}
		cfg.OrchestratorMembers[i].LegacyTaskID = ""
		if cfg.OrchestratorMembers[i].Role == "worker" {
			cfg.OrchestratorMembers[i].Role = "member"
		}
		if cfg.OrchestratorMembers[i].State == "" {
			cfg.OrchestratorMembers[i].State = "active"
		}
	}
	for i := range cfg.Orchestrators {
		if cfg.Orchestrators[i].Status == "" {
			cfg.Orchestrators[i].Status = "active"
		}
		if cfg.Orchestrators[i].ApprovalMode == "" {
			cfg.Orchestrators[i].ApprovalMode = "autonomous"
		}
	}
	cfg.LegacyTasks = nil
	cfg.LegacyTaskMembers = nil
}

func (s *Store) SaveNow() error {
	s.mu.Lock()
	normalizeOrchestrators(&s.cfg)
	data, err := json.MarshalIndent(s.cfg, "", "  ")
	path := s.path
	s.mu.Unlock()
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// Save schedules a debounced flush (non-blocking). Prefer this on hot paths.
func (s *Store) Save() error {
	s.scheduleSave()
	return nil
}

func (s *Store) scheduleSave() {
	select {
	case s.saveCh <- struct{}{}:
	default:
	}
}

func (s *Store) persistLoop() {
	for range s.saveCh {
		s.mu.RLock()
		stopped := s.stopped
		s.mu.RUnlock()
		if stopped {
			return
		}
		// Coalesce rapid Updates (sidebar drag end + theme + layout…).
		time.Sleep(250 * time.Millisecond)
	drain:
		for {
			select {
			case <-s.saveCh:
			default:
				break drain
			}
		}
		_ = s.SaveNow()
	}
}

func (s *Store) Get() AppConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cfg := s.cfg
	if len(cfg.Sessions) > 0 {
		sessions := make([]SessionMeta, len(cfg.Sessions))
		copy(sessions, cfg.Sessions)
		for i := range sessions {
			if len(sessions[i].RewoundFrom) > 0 {
				sessions[i].RewoundFrom = append([]string(nil), sessions[i].RewoundFrom...)
			}
		}
		cfg.Sessions = sessions
	}
	// These change in place while they are read (a job ends, a member is
	// released), so a snapshot has its own copy.
	cfg.Projects = slices.Clone(cfg.Projects)
	cfg.Orchestrators = slices.Clone(cfg.Orchestrators)
	cfg.OrchestratorMembers = slices.Clone(cfg.OrchestratorMembers)
	cfg.OrchestratorGates = slices.Clone(cfg.OrchestratorGates)
	cfg.Bots = slices.Clone(cfg.Bots)
	for i := range cfg.Bots {
		cfg.Bots[i].WorktreeIDs = slices.Clone(cfg.Bots[i].WorktreeIDs)
		cfg.Bots[i].FollowedSessionIDs = slices.Clone(cfg.Bots[i].FollowedSessionIDs)
	}
	cfg.BotJobs = slices.Clone(cfg.BotJobs)
	cfg.ArchivedBotJobs = slices.Clone(cfg.ArchivedBotJobs)
	return cfg
}

func (s *Store) Update(fn func(cfg *AppConfig)) error {
	s.mu.Lock()
	fn(&s.cfg)
	hook := s.onUpdate
	s.mu.Unlock()
	s.scheduleSave()
	if hook != nil {
		hook()
	}
	return nil
}

// SetOnUpdate registers fn to run after every Update. It must not block:
// Update is on hot paths.
func (s *Store) SetOnUpdate(fn func()) {
	s.mu.Lock()
	s.onUpdate = fn
	s.mu.Unlock()
}

// Close flushes pending writes. Call on app shutdown.
func (s *Store) Close() {
	s.mu.Lock()
	s.stopped = true
	s.mu.Unlock()
	_ = s.SaveNow()
}
