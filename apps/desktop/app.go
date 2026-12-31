package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"os"
	"path/filepath"
	"qterm/internal/account"
	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/bridge"
	"qterm/internal/agentpick"
	"qterm/internal/appext"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/bots"
	"qterm/internal/browser"
	"qterm/internal/chat"
	"qterm/internal/computeruse"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/dictation"
	"qterm/internal/doodles"
	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/globhotkey"
	"qterm/internal/hooks"
	"qterm/internal/keepawake"
	"qterm/internal/localmedia"
	"qterm/internal/lsp"
	"qterm/internal/notch"
	"qterm/internal/notch/panel"
	"qterm/internal/notify"
	"qterm/internal/orchestrators"
	"qterm/internal/osc133"
	"qterm/internal/oscnotify"
	"qterm/internal/project"
	"qterm/internal/promptstash"
	ptymgr "qterm/internal/pty"
	"qterm/internal/ptyemit"
	"qterm/internal/relaunch"
	"qterm/internal/schedules"
	"qterm/internal/scrollback"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
	"qterm/internal/shellint"
	"qterm/internal/symbols"
	"qterm/internal/sysperm"
	"qterm/internal/termquery"
	"qterm/internal/update"
	"slices"
	"sync"
	"sync/atomic"
	"time"
)

type App struct {
	app              *application.App
	windows          *appwin.Registry
	store            *config.Store
	pty              *ptymgr.Manager
	projects         *project.Service
	hooks            *hooks.Host
	scrollback       *scrollback.Store
	ptyOut           *ptyemit.Coalescer
	bridge           *bridge.Server
	plugins          *pluginGate // agents whose plugin is being updated
	control          *control.Server
	activity         *activity.Tracker // what every session's agent is doing
	trayLater        trayTimer
	handoffs         *control.HandoffStore
	follows          *control.FollowRegistry
	chat             *chat.Manager
	chatCatalog      *chat.Catalog
	shuttingDown     bool
	focusMu          sync.RWMutex
	focusedSessionID string
	panelTabs        panelTabs // tabs moving between windows
	ownersNow        atomic.Pointer[ownersSnapshot]
	agentMu          sync.Mutex
	agentBind        map[string]string // CLI session id → Qterm session id (sticky)
	agentLastQterm   string            // last Qterm pane that received agent activity
	pendingSlashAuto map[string]slashAutoPending
	nudgeMu          sync.Mutex
	nudgeSeen        map[string]struct{}      // sessionID\0cli — already nudged
	nudgeTimers      map[string][]*time.Timer // sessionID → 10s/20s/50s checks
	acpMu            sync.Mutex
	acpSessions      map[string]*acpSession
	modelLooks       modelLooks
	acpStarts        map[string]*acpStart // in-flight starts later callers wait on
	media            localmedia.Server    // pictures, video and sound shown in chats
	pendingOnce      sync.Once
	pendingHandoffs  *sessionhandoff.PendingStore // hand-offs waiting for a chat's next message; use handoffsWaiting
	sideMu           sync.Mutex
	sideChats        map[string]*sideChatSession // parentSessionID → live side chat
	sideStarts       map[string]*sideChatStart   // in-flight side chat starts
	// chatProviderFor swaps the adapter → chat provider lookup (tests).
	chatProviderFor        func(adapterID string) (agentcli.ChatProvider, bool)
	historyMu              sync.Mutex
	historyLoads           map[string]chan struct{}
	historyDone            map[string]bool
	talk                   talkIndex // what was said in every session, for searching
	turnMu                 sync.Mutex
	turnEnds               map[string]turnEnd
	turnWaiters            map[string][]chan turnEnd
	followMu               sync.Mutex
	followSent             map[string][]time.Time // session id → recent updates to its followers
	botMailOnce            sync.Once
	botMail                *bots.Mailroom
	botAlertMu             sync.Mutex
	botAlerts              map[string]string // bot session → what it wants said when its turn ends
	botMailDelay           time.Duration     // overrides bots.MailDelay (tests)
	agentHealthOnce        sync.Once
	agentHealth            *agentpick.Health // use health()
	failureHooks           []turnFailureHook
	tasks                  taskTimers                   // delegated work whose turn has just ended
	askLimitReset          func(adapterID string) int64 // overrides the usage service (tests)
	botBudgetOnce          sync.Once
	botBudgets             *bots.Budgets
	botPeerMu              sync.Mutex
	botPeerSent            map[string][]time.Time     // sender id → recent peer/ask_bot sends
	botAskers              map[string]map[string]bool // bot id → session ids that called ask_bot
	chatCtxMu              sync.Mutex
	chatContext            map[string]chatContextSnap
	planMu                 sync.Mutex
	sessionPlans           map[string][]chat.PlanStep
	chatRunsMu             sync.RWMutex
	chatRuns               map[string]*chatRun // commands run from a chat, by terminal id
	approvalMu             sync.Mutex
	approvals              map[string]chan agentcli.ChatApprovalResponse
	ready                  bool
	pluginRefreshMu        sync.Mutex
	pluginRefresh          []string
	upd                    *update.Service
	updates                updateClock
	unsaved                unsavedWork
	opening                windowOpening
	relaunchMu             sync.Mutex
	relaunchTabs           chan json.RawMessage // waiting for the window's open tabs
	relaunched             relaunch.Note        // what the last run left for this one
	poster                 notify.Poster
	waitingMu              sync.Mutex
	keepAwake              keepAwakeState
	lastNeeds              map[string]time.Time
	shells                 *osc133.Tracker
	oscNotes               *oscnotify.Tracker
	windowMu               sync.Mutex
	windowHidden           bool
	hideAfterFullscreen    bool
	lsp                    *lsp.Manager
	appext                 *appext.Manager
	activityLook           atomic.Pointer[ActivityLook]
	appextBars             appextBarState
	browser                *browser.Manager
	browserHist            *browser.History
	browserExt             *browser.ExtensionManager
	browserLogs            logNews
	browserPerms           *browser.Permissions
	schedules              *schedules.Service
	accounts               *account.Store
	orchestratorMessagesMu sync.Mutex
	orchestratorMessages   *orchestrators.MessageStore
	// worktreeMadeAt is when a bot made each worktree (path -> time.Time).
	worktreeMadeAt sync.Map
	// botSweeping marks bots whose worktrees are being swept.
	botSweeping sync.Map
	// gateWaiters are team_request_gate calls held open for the user.
	gateWaiters orchestratorGateWaiters
	// gateTimeout overrides orchestratorGateTimeout (tests).
	gateTimeout      time.Duration
	computer         *computeruse.Service
	dictation        *dictation.Service
	doodles          *doodles.Service
	doodleMenu       atomic.Value // DoodleMenu: what View offers to do with it
	stash            *promptstash.Store
	stashOnce        sync.Once
	instrOnce        sync.Map // sessionID → struct{} once standing instructions injected
	newRoles         sync.Map // sessionID → struct{} whose standing instructions changed since its conversation began
	namesShared      sync.Map // sessionID → conversation and name its agent was last given
	tray             *appTray
	quitMu           sync.Mutex
	quitConfirmed    bool
	quitPromptOpen   bool
	quitPrompter     func(working []string, onDecision func(confirm bool))
	questions        appQuestions
	windowSettings   windowSettings
	shutdownOnce     sync.Once
	menuSetup        bool
	botDragMu        sync.Mutex
	botDrag          *botBubbleDrag
	botResize        *botChatResize
	botChatDismissMu sync.Mutex
	botChatDismissed map[string]time.Time
	botChatAnchors   map[string]BotOverlayChatAnchor
	botPutAwayMu     sync.Mutex
	botPutAway       map[string]bool
	botMenuMu        sync.Mutex
	botMenuBotID     string
	botLiveNoteMu    sync.Mutex
	botLiveNotes     map[string]BotOverlayNote
	botFrontMu       sync.Mutex
	botFrontTimer    *time.Timer
	botScreensTimer  *time.Timer
	appInFront       bool
	notch            *notch.Controller
	notchDesk        *panel.Desk
	notchSyncMu      sync.Mutex
	notchFrontMu     sync.Mutex
	notchFrontTimer  *time.Timer
	themes           themeMenuState
	hotkeysTaken     hotkeyTaken
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup() {
	a.ready = false
	setDockIcon(appIcon)
	store, err := config.NewStore()
	if err != nil {
		panic(err)
	}
	a.store = store
	a.projects = project.NewService(store)
	cfg := store.Get()

	sb, err := scrollback.NewStore(filepath.Join(store.DataDir(), "scrollback"))
	if err != nil {
		panic(err)
	}
	a.scrollback = sb

	a.ptyOut = ptyemit.New(a.emitPtyData)
	a.pty = ptymgr.NewManager(cfg.Shell, a.onPtyData, a.onPtyExit)
	if exe, err := os.Executable(); err == nil {
		a.pty.SetPathPrefix(filepath.Dir(exe))
	}
	intDir := filepath.Join(store.DataDir(), "shellint")
	if err := shellint.Install(intDir); err == nil {
		a.pty.SetIntegrationDir(intDir)
	}
	fsx.OnChange(func(path string) { a.emit("fs:changed", map[string]any{"path": path}) })
	a.initNotify()
	a.initNotch()
	a.initShellTracker()
	a.initSystemHotkeys()
	// Finder-launched apps miss Homebrew/nvm PATH — enrich before CLI detection.
	agentcli.EnsureUserPath()
	a.hooks = hooks.NewHost(store.HooksDir(), a.onHookIntent)
	a.chatCatalog = chat.NewCatalog(store.DataDir())
	a.activity = a.newActivity()
	a.startAgentBridge()
	a.startHarness()
	a.startBrowser()
	a.startSchedules()
	a.startComputerUse()
	a.startDictation()
	sysperm.ConfigureTCC(store.DataDir(), appmode.AppVersion)
	go sysperm.ClearStaleTCC(func() bool {
		if a.dictation == nil {
			return false
		}
		st := a.dictation.Status()
		if !st.Supported {
			return false
		}
		return st.Speech == "granted"
	})
	a.startAppExtensions()
	a.startDoodles()
	a.startKeepAwake()

	a.loadBotPutAway()

	// Recreate terminals from last session
	a.restoreSessions()
	a.startDelegation()
	a.startBots()
	a.startOrchestrators()
	// Menu.Update no-ops while app.running is false, and Menu.Set then panics
	// on a nil macosMenu. ServiceStartup runs before that flag flips, so wire
	// the menu on ApplicationStarted (after the native loop is live).
	a.app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(_ *application.ApplicationEvent) {
		application.InvokeAsync(a.setupMenu)
		a.startNotch()
		a.followScreens()
	})
	a.ready = true
	a.noteLaunchVersion()
	a.startProviderUpdates()
	a.startAppUpdates()
	a.startPluginUpkeep()
	a.startUsage()
	// Best-effort notify; WindowRuntimeReady also emits once the main webview is live.
	a.emit("app:ready")
	go a.prewarmWorkspace()
	go a.runIdleSweep()
	a.startTalkIndex()
	go a.runLimitClock()
	a.startModelLooks()
}

// prewarmWorkspace populates file indexes, FSEvents watchers, git status,
// and symbol index for the primary project behind first paint so Quick Open
// and Git open warm.
func (a *App) prewarmWorkspace() {
	time.Sleep(800 * time.Millisecond)
	if a.shuttingDown || a.projects == nil {
		return
	}
	list := a.projects.List()
	warmedSymbols := false
	for _, p := range list {
		if a.shuttingDown {
			return
		}
		if p.ID == project.HomeID || p.Path == "" {
			continue
		}
		fsx.ListFiles(p.Path)
		git.Probe(p.Path)
		if !warmedSymbols {
			symbols.List(p.Path)
			warmedSymbols = true
		}
	}
}

// onMainReady runs when the main window runtime is ready — reliable emit point.
func (a *App) onMainReady() {
	dropAppextAsks()
	if a.ready {
		a.emit("app:ready")
		_ = a.SyncBotOverlays()
	}
}

// Ready reports whether Go startup finished (store / projects / pty).
func (a *App) Ready() bool {
	return a != nil && a.ready
}

func (a *App) shutdown() {
	a.shutdownOnce.Do(func() {
		a.applyUpdateOnQuit()
		a.shuttingDown = true
		// Lid-closed sleep is a system-wide pmset flag; never leave it set behind us.
		_ = keepawake.Set(false)
		globhotkey.UnregisterAll()
		a.destroyTray()
		a.stopNotch()
		a.mailroom().Close()
		a.closeSecondaryWindows()
		a.closeAllSideChats()
		a.closeAllACP()
		if a.lsp != nil {
			a.lsp.ShutdownAll()
		}
		if a.ptyOut != nil {
			a.ptyOut.FlushAll()
		}
		if a.browser != nil {
			a.browser.FlushTabs()
		}
		a.stopTalkIndex()
		a.activity.Close()
		a.stopSchedules()
		a.stopProviderUpdates()
		a.stopPluginUpkeep()
		a.stopUsage()
		a.stopComputerUse()
		a.stopDictation()
		a.stopDoodles()
		a.stopHarness()
		fsx.CloseWatchers()
		if a.bridge != nil {
			_ = a.bridge.Stop(context.Background())
		}
		if a.appext != nil {
			a.appext.Stop()
		}
		a.media.Stop()
		if a.chatCatalog != nil {
			a.chatCatalog.Flush()
		}
		if a.scrollback != nil {
			a.scrollback.Close()
		}
		if a.store != nil {
			a.store.Close()
		}
		if a.pty != nil {
			a.pty.CloseAll()
		}
		if a.hooks != nil {
			for _, h := range a.hooks.List() {
				_ = a.hooks.Deactivate(h.Manifest.ID)
			}
		}
	})
}

func (a *App) restoreSessions() {
	cfg := a.store.Get()
	for i, meta := range cfg.Sessions {
		if meta.Archived {
			continue
		}
		resumeAgent := meta.AgentCLI != "" && meta.AgentSessionID != ""
		if a.scrollback != nil {
			// Always Load scrollback - it applies restoreFilter to strip TUI
			// content (alt-screen, fullscreen clears) while preserving shell
			// history. Agent sessions benefit from keeping prior context.
			a.scrollback.Load(meta.ID)
		}
		cwd := a.usableCwd(meta.Cwd, meta.ProjectID)
		created := meta.CreatedAt
		if created.IsZero() {
			// Older configs: preserve prior config order as start time.
			created = time.Unix(0, int64(i+1)*int64(time.Millisecond))
		}
		_, err := a.pty.Create(ptymgr.CreateOpts{
			ID:        meta.ID,
			Name:      meta.Name,
			ProjectID: meta.ProjectID,
			Cwd:       cwd,
			Pinned:    meta.Pinned,
			CreatedAt: created,
		})
		if err != nil {
			println("restore session failed:", meta.ID, err.Error())
			continue
		}
		if resumeAgent {
			a.bindAgentSession(meta.AgentSessionID, meta.ID)
			// A chat-view session continues in its chat, not in the hidden shell.
			if meta.View != sessionlaunch.ViewChat {
				a.writeResumeCommand(meta.ID, meta.AgentCLI, meta.AgentSessionID)
			}
		}
	}
	// Tell the UI restore finished — bootstrap may have raced ListSessions.
	if a.app != nil {
		a.emit("sessions:changed")
	}
}

func (a *App) onPtyData(sessionID string, data []byte) {
	// Answer DA / OSC color queries in-process (like native terminals) so
	// zsh/p10k do not time out waiting on the webview round-trip. Strip those
	// queries from the forward path to avoid double replies from xterm.
	forward, replies, urgent := termquery.Process(data, termquery.DefaultColors)
	if len(replies) > 0 && a.pty != nil {
		_ = a.pty.Write(sessionID, replies)
	}
	if len(forward) == 0 {
		return
	}
	if a.ptyOut != nil {
		if urgent {
			a.ptyOut.PushImmediate(sessionID, forward)
		} else {
			a.ptyOut.Push(sessionID, forward)
		}
		return
	}
	a.emitPtyData(sessionID, forward)
}

func (a *App) emitPtyData(sessionID string, data []byte) {
	if a.chatRunOutput(sessionID, data) {
		return
	}
	if a.oscNotes != nil {
		data = a.oscNotes.Feed(sessionID, data)
	}
	if len(data) == 0 {
		return
	}
	if a.shells != nil {
		a.shells.Feed(sessionID, data)
	}
	var seq uint64
	if a.scrollback != nil {
		seq = a.scrollback.Append(sessionID, data)
	}
	a.emit("pty:data", map[string]any{
		"sessionId": sessionID,
		"data":      base64.StdEncoding.EncodeToString(data),
		"seq":       seq,
	})
	if a.hooks != nil {
		a.hooks.BroadcastOutput(sessionID, data)
	}
}

func (a *App) onPtyExit(sessionID string, code int) {
	// Its last lines first, or they would arrive after the news that it ended.
	if a.ptyOut != nil {
		a.ptyOut.Remove(sessionID)
	}
	if a.chatRunEnded(sessionID, code) {
		return
	}
	a.cancelConnectNudgeChecks(sessionID)
	a.installerFinished(sessionID)
	a.mcpSignInFinished(sessionID, code, true)
	a.activity.Forget(sessionID)
	a.clearSessionNotifications(sessionID)
	if a.shells != nil {
		a.shells.Remove(sessionID)
	}
	if a.oscNotes != nil {
		a.oscNotes.Remove(sessionID)
	}
	a.emit("pty:exit", map[string]any{
		"sessionId": sessionID,
		"code":      code,
	})
	if a.hooks != nil {
		a.hooks.BroadcastExit(sessionID, code)
	}
	// Keep sessions on disk when the app is quitting so they restore next launch.
	if a.shuttingDown {
		return
	}
	// Archive keeps meta (and scrollback) while the PTY is gone.
	if meta, ok := a.sessionMeta(sessionID); ok && meta.Archived {
		a.emit("sessions:changed")
		a.emit("sessions:archived-changed")
		return
	}
	a.closeACP(sessionID)
	a.taskClosed(sessionID)
	a.sessionEnded(sessionID)
	a.removeSessionMeta(sessionID)
	a.emit("sessions:changed")
}

func (a *App) removeSessionMeta(sessionID string) {
	a.clearAgentBindsForQterm(sessionID)
	a.handoffsWaiting().Clear(sessionID)
	defer a.sessionIndex().Forget(sessionID)
	if a.scrollback != nil {
		a.scrollback.Remove(sessionID)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		next := make([]config.SessionMeta, 0, len(cfg.Sessions))
		for _, s := range cfg.Sessions {
			if s.ID != sessionID {
				next = append(next, s)
			}
		}
		cfg.Sessions = next
		// Drop leaves that pointed at this session from layouts.
		for key, layout := range cfg.Layouts {
			cleaned, changed := pruneSessionFromLayout(layout, sessionID)
			if changed {
				if cleaned.Type == "" {
					delete(cfg.Layouts, key)
				} else {
					cfg.Layouts[key] = cleaned
				}
			}
		}
	})
}

func pruneSessionFromLayout(node config.SplitNode, sessionID string) (config.SplitNode, bool) {
	if node.Type == "leaf" {
		at := slices.Index(node.Tabs, sessionID)
		if at < 0 && node.SessionID != sessionID {
			return node, false
		}
		// The pane's other tabs stay: a file or another session beside it.
		tabs := slices.DeleteFunc(slices.Clone(node.Tabs), func(id string) bool { return id == sessionID })
		if len(tabs) == 0 && (node.SessionID == sessionID || node.SessionID == "") {
			return config.SplitNode{}, true
		}
		node.Tabs = tabs
		if node.SessionID == sessionID {
			node.SessionID = tabs[min(max(at, 0), len(tabs)-1)]
		}
		return node, true
	}
	if node.Type != "split" || len(node.Children) != 2 {
		return node, false
	}
	left, lchg := pruneSessionFromLayout(node.Children[0], sessionID)
	right, rchg := pruneSessionFromLayout(node.Children[1], sessionID)
	if !lchg && !rchg {
		return node, false
	}
	if left.Type == "" {
		return right, true
	}
	if right.Type == "" {
		return left, true
	}
	node.Children = []config.SplitNode{left, right}
	return node, true
}

func (a *App) onHookIntent(intent hooks.Intent) {
	out := agentcli.Intent{
		ID:        intent.ID,
		HookID:    intent.HookID,
		SessionID: intent.SessionID,
		Type:      intent.Type,
		Payload:   intent.Payload,
	}
	if state, ok := intent.Payload["state"].(string); ok && intent.Type == agentcli.IntentAnimate {
		ev := activity.EventFor(activity.Status(state))
		out.Event = &ev
	}
	a.noteAgentEvent(out)
	a.emitHookIntent(out)
}

// --- About ---

func (a *App) AboutInfo() appmode.AboutInfo {
	return appmode.About()
}

// --- Agent CLI plugins / legacy intent resolve ---

func (a *App) ResolveHookIntent(intentID string, approved bool) (map[string]any, error) {
	if a.hooks == nil {
		return map[string]any{"ok": true}, nil
	}
	result, err := a.hooks.ResolveIntent(intentID, approved)
	if err != nil {
		return nil, err
	}
	if approved {
		if write, _ := result["writePty"].(bool); write {
			if cmd, ok := result["command"].(string); ok {
				if sid, ok := result["sessionId"].(string); ok && sid != "" {
					_ = a.pty.Write(sid, []byte(cmd+"\n"))
				}
			}
		}
	}
	return result, nil
}
