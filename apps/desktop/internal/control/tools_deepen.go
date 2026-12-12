package control

// deepenTools returns control tools added after the expand tip (past sessions,
// diagnostics, richer bots/teams, app extensions, MCP live status).
func deepenTools() []Tool {
	return []Tool{
		{
			Name:        "find_past_sessions",
			Description: "Search past agent conversations on disk (and match open or archived sessions).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
					"query":     map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "reopen_session",
			Description: "Reopen a past conversation by id: focus if already open, restore from archive, or resume into a new session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"conversationId"},
				"properties": map[string]any{
					"conversationId": map[string]any{"type": "string"},
					"projectId":      map[string]any{"type": "string"},
					"adapterId":      map[string]any{"type": "string"},
					"name":           map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "read_problems",
			Description: "Read known language-server diagnostics for a project (cached publishDiagnostics).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
					"paths":     map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
				},
			},
		},
		{
			Name:        "bot_dispatch",
			Description: "Spawn a worker session under the caller's bot, attach a job, and deliver the brief.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"title", "brief"},
				"properties": map[string]any{
					"title":     map[string]any{"type": "string"},
					"brief":     map[string]any{"type": "string"},
					"projectId": map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_tell",
			Description: "Send a short message to other bots (by id) or all bots.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"message"},
				"properties": map[string]any{
					"to":      map[string]any{"description": "Bot ids, or the string \"all\"."},
					"message": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_remember",
			Description: "Append one line to the caller's bot MEMORY.md.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"note"},
				"properties": map[string]any{
					"note":  map[string]any{"type": "string"},
					"botId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_cancel_job",
			Description: "Cancel a live bot job the caller owns.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"jobId"},
				"properties": map[string]any{
					"jobId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_unfollow_session",
			Description: "Stop the caller's bot from following a session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"botId":     map[string]any{"type": "string"},
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "team_roster",
			Description: "Roster for the caller's team (or teamId) with live member status.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"teamId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "team_message",
			Description: "Send a team note or handoff body to a member session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"to", "body"},
				"properties": map[string]any{
					"teamId": map[string]any{"type": "string"},
					"to":     map[string]any{"type": "string", "description": "Member session id"},
					"body":   map[string]any{"type": "string"},
					"kind":   map[string]any{"type": "string", "description": "note, question, answer, or handoff"},
				},
			},
		},
		{
			Name:        "team_request_gate",
			Description: "Request a human approval gate for the caller's team.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"summary"},
				"properties": map[string]any{
					"teamId":     map[string]any{"type": "string"},
					"checkpoint": map[string]any{"type": "string"},
					"summary":    map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "team_finish",
			Description: "Lead-only: mark the team finished with a short summary.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"summary"},
				"properties": map[string]any{
					"teamId":  map[string]any{"type": "string"},
					"summary": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "team_hire",
			Description: "Lead-only: hire a new team member seat (spawns a session).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"role", "title", "charter"},
				"properties": map[string]any{
					"teamId":    map[string]any{"type": "string"},
					"role":      map[string]any{"type": "string"},
					"title":     map[string]any{"type": "string"},
					"charter":   map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "app_extension_guide",
			Description: "Short guide for packaging a Qterm app extension.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "app_extension_list",
			Description: "List installed app extensions.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "app_extension_validate",
			Description: "Validate an extension folder (reads qterm-extension.json without installing).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"path"},
				"properties": map[string]any{
					"path": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "app_extension_install",
			Description: "Install an extension from a local folder, zip path, or https URL. Asks the user; agents never force install.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": map[string]any{"type": "string"},
					"url":  map[string]any{"type": "string", "description": "https URL of a zip archive"},
					"kind": map[string]any{"type": "string", "description": "folder, zip, or url"},
				},
			},
		},
		{
			Name:        "app_extension_reload",
			Description: "Reload an installed extension by id.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"id"},
				"properties": map[string]any{
					"id": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "app_extension_logs",
			Description: "Tail background logs for an extension.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"id"},
				"properties": map[string]any{
					"id":    map[string]any{"type": "string"},
					"limit": map[string]any{"type": "number"},
				},
			},
		},
		{
			Name:        "list_mcp_status",
			Description: "Project-wide MCP connector status for an agent (health check).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string"},
					"force":     map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "chat_mcp_servers",
			Description: "Live MCP servers attached to one chat session, when the agent supports it.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "reconnect_mcp",
			Description: "Reconnect one MCP server on a live chat session without restarting the agent turn from scratch.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId", "name"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"name":      map[string]any{"type": "string"},
				},
			},
		},
	}
}

func runDeepenTool(host Host, tool, caller string, args map[string]any) (any, error, bool) {
	switch tool {
	case "find_past_sessions":
		out, err := host.FindPastSessions(caller, args)
		return out, err, true
	case "reopen_session":
		out, err := host.ReopenSession(caller, args)
		return out, err, true
	case "read_problems":
		out, err := host.ReadProblems(caller, args)
		return out, err, true
	case "bot_dispatch":
		out, err := host.BotDispatch(caller, args)
		return out, err, true
	case "bot_tell":
		out, err := host.BotTell(caller, args)
		return out, err, true
	case "bot_remember":
		out, err := host.BotRemember(caller, args)
		return out, err, true
	case "bot_cancel_job":
		out, err := host.BotCancelJob(caller, args)
		return out, err, true
	case "bot_unfollow_session":
		out, err := host.BotUnfollowSession(caller, args)
		return out, err, true
	case "team_roster":
		out, err := host.TeamRoster(caller, args)
		return out, err, true
	case "team_message":
		out, err := host.TeamMessage(caller, args)
		return out, err, true
	case "team_request_gate":
		out, err := host.TeamRequestGate(caller, args)
		return out, err, true
	case "team_finish":
		out, err := host.TeamFinish(caller, args)
		return out, err, true
	case "team_hire":
		out, err := host.TeamHire(caller, args)
		return out, err, true
	case "app_extension_guide":
		out, err := host.AppExtensionGuide(caller, args)
		return out, err, true
	case "app_extension_list":
		out, err := host.AppExtensionList(caller, args)
		return out, err, true
	case "app_extension_validate":
		out, err := host.AppExtensionValidate(caller, args)
		return out, err, true
	case "app_extension_install":
		out, err := host.AppExtensionInstall(caller, args)
		return out, err, true
	case "app_extension_reload":
		out, err := host.AppExtensionReload(caller, args)
		return out, err, true
	case "app_extension_logs":
		out, err := host.AppExtensionLogs(caller, args)
		return out, err, true
	case "list_mcp_status":
		out, err := host.ListMcpStatus(caller, args)
		return out, err, true
	case "chat_mcp_servers":
		out, err := host.ChatMcpServers(caller, args)
		return out, err, true
	case "reconnect_mcp":
		out, err := host.ReconnectMcp(caller, args)
		return out, err, true
	default:
		return runMoreBrowserTool(host, tool, caller, args)
	}
}
