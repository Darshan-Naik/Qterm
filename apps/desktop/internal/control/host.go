package control

// Host is implemented by the app so control tools can drive sessions.
type Host interface {
	ListProjects() []map[string]any
	ListSessions(callerSessionID string) []SessionView
	SpawnSession(callerSessionID string, args map[string]any) (SessionView, error)
	SendPrompt(callerSessionID, sessionID, prompt string) error
	InterruptSession(callerSessionID, sessionID string) error
	CloseSession(callerSessionID, sessionID string) error
	RenameSession(callerSessionID, sessionID, name string) error
	NotifyUser(callerSessionID, title, body string, focus bool) error
	ReadHandoff(callerSessionID, handoffID string) (string, error)
	SessionStatus(sessionID string) SessionStatus

	BrowserOpen(callerSessionID string, args map[string]any) (any, error)
	BrowserListTabs(callerSessionID string, args map[string]any) (any, error)
	BrowserNavigate(callerSessionID string, args map[string]any) (any, error)
	BrowserClose(callerSessionID string, args map[string]any) (any, error)
	BrowserSnapshot(callerSessionID string, args map[string]any) (any, error)
	BrowserAct(callerSessionID string, args map[string]any) (any, error)
	BrowserAnnotate(callerSessionID string, args map[string]any) (any, error)

	AutomationsList(callerSessionID string, args map[string]any) (any, error)
	AutomationsCreate(callerSessionID string, args map[string]any) (any, error)
	AutomationsUpdate(callerSessionID string, args map[string]any) (any, error)
	AutomationsDelete(callerSessionID string, args map[string]any) (any, error)
	AutomationsRunNow(callerSessionID string, args map[string]any) (any, error)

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
	ListBotJobs(callerSessionID string, args map[string]any) (any, error)
	AttachBotJob(callerSessionID string, args map[string]any) (any, error)
	UpdateBotJob(callerSessionID string, args map[string]any) (any, error)
	BotFollowSession(callerSessionID string, args map[string]any) (any, error)

	// Team helpers
	ListTeams(callerSessionID string, args map[string]any) (any, error)
	GetTeam(callerSessionID string, args map[string]any) (any, error)
	SetTeamMemberState(callerSessionID string, args map[string]any) (any, error)
	SendTeamPrompt(callerSessionID string, args map[string]any) (any, error)

	// Computer use (gated by Settings → Permissions)
	ComputerUseEnabled() bool
	ComputerCall(callerSessionID, method string, params map[string]any) (map[string]any, error)
}
