package control

// Host is implemented by the app so control tools can drive sessions.
type Host interface {
	// Caller resolves a session id to who it is. ok is false for a session the
	// app doesn't know (one it didn't start).
	Caller(sessionID string) (Caller, bool)

	ListProjects(callerSessionID string) []ProjectView
	ListSessions(callerSessionID, projectID string) ([]SessionView, error)
	SpawnSession(callerSessionID string, args map[string]any) (SessionView, error)
	ListAgents(callerSessionID string, args map[string]any) (any, error)
	DelegateTask(callerSessionID string, args map[string]any) (any, error)
	BecomeOrchestrator(callerSessionID string, args map[string]any) (any, error)
	ReassignTask(callerSessionID string, args map[string]any) (any, error)
	SendPrompt(callerSessionID, sessionID, prompt string) error
	InterruptSession(callerSessionID, sessionID string) error
	CloseSession(callerSessionID, sessionID string) error
	RenameSession(callerSessionID, sessionID, name string) error
	NotifyUser(callerSessionID, title, body string, focus bool) (Delivery, error)
	ReadHandoff(callerSessionID, handoffID string) (string, error)
	SessionStatus(sessionID string) SessionStatus
	MoveSession(callerSessionID string, args map[string]any) (any, error)
	SwitchToWorktree(callerSessionID string, args map[string]any) (any, error)

	TerminalHost
	ManageHost

	BrowserOpen(callerSessionID string, args map[string]any) (any, error)
	BrowserListTabs(callerSessionID string, args map[string]any) (any, error)
	BrowserNavigate(callerSessionID string, args map[string]any) (any, error)
	BrowserClose(callerSessionID string, args map[string]any) (any, error)
	BrowserSnapshot(callerSessionID string, args map[string]any) (any, error)
	BrowserAct(callerSessionID string, args map[string]any) (any, error)
	BrowserAnnotate(callerSessionID string, args map[string]any) (any, error)

	SchedulesList(callerSessionID string, args map[string]any) (any, error)
	SchedulesCreate(callerSessionID string, args map[string]any) (any, error)
	SchedulesUpdate(callerSessionID string, args map[string]any) (any, error)
	SchedulesDelete(callerSessionID string, args map[string]any) (any, error)
	SchedulesRunNow(callerSessionID string, args map[string]any) (any, error)
	SchedulesCancel(callerSessionID string, args map[string]any) (any, error)

	// Follow / status helpers
	GetSessionStatus(callerSessionID string, args map[string]any) (any, error)
	FollowSession(callerSessionID string, args map[string]any) (any, error)
	UnfollowSession(callerSessionID string, args map[string]any) (any, error)
	ListFollowed(callerSessionID string, args map[string]any) (any, error)
	WaitSession(callerSessionID string, args map[string]any) (any, error)
	ReadSessionOutput(callerSessionID string, args map[string]any) (any, error)

	// Worktree helpers
	ListWorktrees(callerSessionID string, args map[string]any) (any, error)
	SuggestWorktree(callerSessionID string, args map[string]any) (any, error)
	CreateWorktree(callerSessionID string, args map[string]any) (any, error)
	RemoveWorktree(callerSessionID string, args map[string]any) (any, error)

	// Bot helpers
	ListBots(callerSessionID string, args map[string]any) (any, error)
	BotFollowSession(callerSessionID string, args map[string]any) (any, error)
	UpdateBotJob(callerSessionID string, args map[string]any) (any, error)

	// Orchestrator helpers
	ListOrchestrators(callerSessionID string, args map[string]any) (any, error)
	GetOrchestrator(callerSessionID string, args map[string]any) (any, error)
	SetOrchestratorMemberState(callerSessionID string, args map[string]any) (any, error)
	SendOrchestratorPrompt(callerSessionID string, args map[string]any) (any, error)

	// Past sessions / diagnostics
	FindPastSessions(callerSessionID string, args map[string]any) (any, error)
	ReopenSession(callerSessionID string, args map[string]any) (any, error)
	ReadProblems(callerSessionID string, args map[string]any) (any, error)

	DoodlePreview(callerSessionID string, args map[string]any) (any, error)

	// Bot deepen
	BotDispatch(callerSessionID string, args map[string]any) (any, error)
	BotJobs(callerSessionID string, args map[string]any) (any, error)
	BotMessageJob(callerSessionID string, args map[string]any) (any, error)
	BotArchiveJobs(callerSessionID string, args map[string]any) (any, error)
	BotRestoreJob(callerSessionID string, args map[string]any) (any, error)
	BotSessions(callerSessionID string, args map[string]any) (any, error)
	BotStartSession(callerSessionID string, args map[string]any) (any, error)
	BotSetAccess(callerSessionID string, args map[string]any) (any, error)
	BotEndSessions(callerSessionID string, args map[string]any) (any, error)
	BotRoster(callerSessionID string, args map[string]any) (any, error)
	BotTell(callerSessionID string, args map[string]any) (any, error)
	BotRemember(callerSessionID string, args map[string]any) (any, error)
	BotReadMemory(callerSessionID string, args map[string]any) (any, error)
	BotWriteMemory(callerSessionID string, args map[string]any) (any, error)
	BotSaveNote(callerSessionID string, args map[string]any) (any, error)
	BotDeleteNote(callerSessionID string, args map[string]any) (any, error)
	BotExpress(callerSessionID string, args map[string]any) (any, error)
	BotAnswerSession(callerSessionID string, args map[string]any) (any, error)
	BotCancelJob(callerSessionID string, args map[string]any) (any, error)
	BotUnfollowSession(callerSessionID string, args map[string]any) (any, error)
	AskBot(callerSessionID string, args map[string]any) (any, error)
	CreateBot(callerSessionID string, args map[string]any) (any, error)
	UpdateBot(callerSessionID string, args map[string]any) (any, error)

	// Chat plan / wrap-up
	UpdatePlan(callerSessionID string, args map[string]any) (any, error)
	WrapUp(callerSessionID string, args map[string]any) (any, error)

	// Worker job tools
	JobReport(callerSessionID string, args map[string]any) (any, error)
	JobAsk(callerSessionID string, args map[string]any) (any, error)

	// Orchestrator deepen
	TeamRoster(callerSessionID string, args map[string]any) (any, error)
	TeamMessage(callerSessionID string, args map[string]any) (any, error)
	TeamReport(callerSessionID string, args map[string]any) (any, error)
	TeamInterrupt(callerSessionID string, args map[string]any) (any, error)
	TeamDismiss(callerSessionID string, args map[string]any) (any, error)
	TeamUpdatePlan(callerSessionID string, args map[string]any) (any, error)
	TeamRequestGate(callerSessionID string, args map[string]any) (any, error)
	TeamFinish(callerSessionID string, args map[string]any) (any, error)
	TeamHire(callerSessionID string, args map[string]any) (any, error)
	TeamReassign(callerSessionID string, args map[string]any) (any, error)

	// App extensions
	AppExtensionGuide(callerSessionID string, args map[string]any) (any, error)
	AppExtensionList(callerSessionID string, args map[string]any) (any, error)
	AppExtensionValidate(callerSessionID string, args map[string]any) (any, error)
	AppExtensionInstall(callerSessionID string, args map[string]any) (any, error)
	AppExtensionReload(callerSessionID string, args map[string]any) (any, error)
	AppExtensionLogs(callerSessionID string, args map[string]any) (any, error)
	ListExtensionAgentTools() []Tool
	RunExtensionAgentTool(caller, tool string, args map[string]any) (any, error)

	// MCP live status / reconnect
	ListMcpStatus(callerSessionID string, args map[string]any) (any, error)
	ChatMcpServers(callerSessionID string, args map[string]any) (any, error)
	ReconnectMcp(callerSessionID string, args map[string]any) (any, error)

	// Computer use (gated by Settings → Permissions)
	ComputerUseEnabled() bool
	ComputerCall(callerSessionID, method string, params map[string]any) (map[string]any, error)
}
