package control

// Managing the app itself for the user: its projects, its sessions, its
// orchestrators and its settings.

// ManageHost serves those tools.
type ManageHost interface {
	AddProject(callerSessionID string, args map[string]any) (any, error)
	UpdateProject(callerSessionID string, args map[string]any) (any, error)
	RemoveProject(callerSessionID string, args map[string]any) (any, error)
	ArchiveSession(callerSessionID string, args map[string]any) (any, error)
	PinSession(callerSessionID string, args map[string]any) (any, error)
	ManageOrchestrator(callerSessionID string, args map[string]any) (any, error)
	ReadSettings(callerSessionID string, args map[string]any) (any, error)
	UpdateSettings(callerSessionID string, args map[string]any) (any, error)
	ListSharedMCP(callerSessionID string, args map[string]any) (any, error)
	UpdateSharedMCP(callerSessionID string, args map[string]any) (any, error)
}

// SharedMCPActions is what update_shared_mcp does.
var SharedMCPActions = []any{"add", "move", "remove", "on", "off"}

type manageTool struct {
	Tool
	run func(ManageHost, string, map[string]any) (any, error)
}

// OrchestratorActions is what manage_orchestrator does.
var OrchestratorActions = []any{"pause", "resume", "cancel", "archive", "restore"}

// manageToolList is every tool for managing the app with what runs it. They are
// for a session of the user's or a bot, the two they ask for such things: a
// worker or a team member has its own work to see to (Visible).
var manageToolList = []manageTool{
	{Tool{
		Name:        "add_project",
		Description: "Add a folder on this Mac to the app as a project, as if the user had. Returns its projectId, the existing one when it is open already. It shows in the user's sidebar, so only when they asked, or for work that has to run there. A repository that is not on the Mac has to be cloned first: ask the user where unless you know.",
		InputSchema: objectSchema([]string{"path"}, map[string]any{
			"path": map[string]any{"type": "string", "description": "The folder: absolute, ~/…, or relative to your directory."},
			"name": map[string]any{"type": "string", "description": "Name for it. Defaults to the folder's."},
		}),
	}, ManageHost.AddProject},
	{Tool{
		Name:        "update_project",
		Description: "Rename a project in the app or change its colour, when the user asked. The folder stays as it is.",
		InputSchema: objectSchema([]string{"projectId"}, map[string]any{
			"projectId": map[string]any{"type": "string", "description": "From list_projects."},
			"name":      map[string]any{"type": "string", "description": "New name."},
			"color":     map[string]any{"type": "string", "description": "New colour, as hex: #f87171 red, #fb923c orange, #facc15 yellow, #a3e635 lime, #4ade80 green, #2dd4bf teal, #22d3ee cyan, #60a5fa blue, #818cf8 indigo, #a78bfa violet, #e879f9 fuchsia, #f472b6 pink, #d6a56c tan, #94a3b8 grey."},
		}),
	}, ManageHost.UpdateProject},
	{Tool{
		Name:        "remove_project",
		Description: "Take a project off the app, with all its sessions, open and archived, its orchestrators and its schedules. The folder and everything in it stays on disk. Only when the user asked; they are asked to confirm.",
		InputSchema: objectSchema([]string{"projectId"}, map[string]any{
			"projectId": map[string]any{"type": "string", "description": "From list_projects."},
		}),
	}, ManageHost.RemoveProject},
	{Tool{
		Name:        archiveSession,
		Description: "Put a session away: it stops, leaves the list and stays under Archived with its conversation, which reopen_session brings back. Prefer it over close_session for anything of the user's, and only for what they asked to have put away.",
		InputSchema: objectSchema([]string{"sessionId"}, map[string]any{
			"sessionId": map[string]any{"type": "string", "description": "From list_sessions."},
		}),
	}, ManageHost.ArchiveSession},
	{Tool{
		Name:        "pin_session",
		Description: "Pin a session to the top of its project's list, or unpin it, when the user asked.",
		InputSchema: objectSchema(nil, map[string]any{
			"sessionId": map[string]any{"type": "string", "description": "From list_sessions. Defaults to your own."},
			"pinned":    map[string]any{"type": "boolean", "description": "False to unpin. Defaults to true."},
		}),
	}, ManageHost.PinSession},
	{Tool{
		Name:        "manage_orchestrator",
		Description: "Pause, resume, cancel, archive or restore an orchestrator, when the user asked. Pausing keeps the team where it stands; cancelling releases it, and work on disk stays; archiving one still at work cancels it first. To talk to a team, send_prompt its lead.",
		InputSchema: objectSchema([]string{"orchestratorId", "action"}, map[string]any{
			"orchestratorId": map[string]any{"type": "string", "description": "From list_orchestrators."},
			"action":         map[string]any{"type": "string", "enum": OrchestratorActions},
		}),
	}, ManageHost.ManageOrchestrator},
	{Tool{
		Name:        "read_settings",
		Description: "The app's settings: what each is for, what it is now and what it takes. asksUser marks those the user has to agree to. For what is not here (shortcuts, orchestrator roles, snippets), point the user to Settings.",
		InputSchema: objectSchema(nil, map[string]any{}),
	}, ManageHost.ReadSettings},
	{Tool{
		Name:        "update_settings",
		Description: `Change settings of the app, only when the user asked for it. Keys and values as read_settings gives them, for example {"theme": "light", "fontSize": 14}. For those marked asksUser, the user is asked to confirm first. All of them change, or none.`,
		InputSchema: objectSchema([]string{"changes"}, map[string]any{
			"changes": map[string]any{"type": "object", "description": "Setting key to its new value."},
		}),
	}, ManageHost.UpdateSettings},
	{Tool{
		Name:        "list_shared_mcp",
		Description: "The MCP servers the user shares between all their agents, how each is doing, and those an agent has only for itself, which can be moved to the shared ones.",
		InputSchema: objectSchema(nil, map[string]any{}),
	}, ManageHost.ListSharedMCP},
	{Tool{
		Name:        "update_shared_mcp",
		Description: "Add an MCP server for all the user's agents, make one an agent has shared (move), remove a shared one, or switch it on or off for one agent. Only when the user asked; they are asked to confirm. Agents have it from their next start. Never ask for a key in the chat: leave its value empty in env or headers and have the user fill it in under Settings, MCP servers, which is also where they sign in.",
		InputSchema: objectSchema([]string{"action", "name"}, map[string]any{
			"action":  map[string]any{"type": "string", "enum": SharedMCPActions},
			"name":    map[string]any{"type": "string", "description": "The server's name."},
			"command": map[string]any{"type": "string", "description": "To add one that runs here: its command, without arguments."},
			"args":    map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Its arguments."},
			"env":     map[string]any{"type": "object", "description": "Its environment variables."},
			"url":     map[string]any{"type": "string", "description": "To add one that is reached over the network: its address."},
			"headers": map[string]any{"type": "object", "description": "Headers it is called with."},
			"agentId": map[string]any{"type": "string", "description": "For move, on and off: the agent, from list_shared_mcp."},
		}),
	}, ManageHost.UpdateSharedMCP},
}

const archiveSession = "archive_session"

func isManageTool(name string) bool {
	for _, t := range manageToolList {
		if t.Name == name {
			return true
		}
	}
	return false
}

func manageTools() []Tool {
	out := make([]Tool, 0, len(manageToolList))
	for _, t := range manageToolList {
		out = append(out, t.Tool)
	}
	return out
}

func runManageTool(host ManageHost, name, caller string, args map[string]any) (any, error, bool) {
	for _, t := range manageToolList {
		if t.Name == name {
			out, err := t.run(host, caller, args)
			return out, err, true
		}
	}
	return nil, nil, false
}
