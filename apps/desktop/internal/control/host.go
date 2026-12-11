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
}
