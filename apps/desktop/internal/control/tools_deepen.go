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
			Name:        "bot_jobs",
			Description: "List this bot's jobs and where each stands (queued, running, needs-you, done, failed, cancelled).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"live": map[string]any{"type": "boolean", "description": "Only jobs that have not ended."},
				},
			},
		},
		{
			Name:        "bot_message_job",
			Description: "Send a job's worker a message: answer its question, send a correction, or request another pass on an ended job.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"jobId", "message"},
				"properties": map[string]any{
					"jobId":   map[string]any{"type": "string"},
					"message": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_sessions",
			Description: "List the user sessions this bot follows, with project names and live status.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "bot_roster",
			Description: "List the other bots the user keeps, each with its purpose.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "bot_tell",
			Description: "Send a message to other bots (by name or id), or \"all\" for every other bot.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"to", "message"},
				"properties": map[string]any{
					"to":      map[string]any{"description": "Bot names or ids (array or string), or \"all\"."},
					"message": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_remember",
			Description: "Append one dated line to the caller's bot MEMORY.md. Never store secrets.",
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
			Name:        "bot_read_memory",
			Description: "Read the bot's MEMORY.md and list its saved notes, or read one named note when note is given.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"note": map[string]any{"type": "string", "description": "Optional note name to read."},
				},
			},
		},
		{
			Name:        "bot_write_memory",
			Description: "Replace the bot's MEMORY.md with updated content. Never store secrets.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"content"},
				"properties": map[string]any{
					"content": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_save_note",
			Description: "Save or replace a named markdown note in this bot's notes folder.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"name", "content"},
				"properties": map[string]any{
					"name":    map[string]any{"type": "string", "description": "Short note name, e.g. review-style-guide."},
					"content": map[string]any{"type": "string", "description": "Full markdown content."},
				},
			},
		},
		{
			Name:        "bot_delete_note",
			Description: "Remove one of this bot's saved notes by name.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"name"},
				"properties": map[string]any{
					"name": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_express",
			Description: "Put a temporary mood on this bot's face, or \"neutral\" to clear it.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"mood"},
				"properties": map[string]any{
					"mood":    map[string]any{"type": "string", "description": "happy, excited, celebrating, proud, curious, focused, cool, sad, sleepy, or neutral."},
					"seconds": map[string]any{"type": "number", "description": "Duration in seconds (default 60, max 600)."},
				},
			},
		},
		{
			Name:        "bot_answer_session",
			Description: "Answer an agent session that asked this bot a question via ask_bot.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId", "message"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"message":   map[string]any{"type": "string"},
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
			Name:        "ask_bot",
			Description: "Send a question or request to one of the user's bots (by name or id). Its answer arrives back marked as coming from that bot.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"bot", "message"},
				"properties": map[string]any{
					"bot":     map[string]any{"type": "string", "description": "Bot name or id from list_bots."},
					"message": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "create_bot",
			Description: "Set up a new standing bot for the user with a name, purpose, and role instructions (soul). Only when the user asked for one; check list_bots first to avoid duplicates.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"name", "purpose", "soul"},
				"properties": map[string]any{
					"name":       map[string]any{"type": "string", "description": "Short name, like \"Reviewer\"."},
					"purpose":    map[string]any{"type": "string", "description": "One line describing what this bot is for."},
					"soul":       map[string]any{"type": "string", "description": "Who the bot is and how it works: role, boundaries, and reporting style."},
					"adapterId":  map[string]any{"type": "string", "description": "Agent CLI id. Defaults to the app's default agent."},
					"color":      map[string]any{"type": "string", "description": "Optional hex colour for the bot."},
					"icon":       map[string]any{"type": "string", "description": "Optional icon/avatar key."},
					"showBubble": map[string]any{"type": "boolean", "description": "Show floating desktop bubble (defaults true)."},
				},
			},
		},
		{
			Name:        "update_bot",
			Description: "Change a bot's name, purpose, soul, agent, colour, icon, or floating bubble setting. Send only the fields that change.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"bot"},
				"properties": map[string]any{
					"bot":        map[string]any{"type": "string", "description": "Bot name or id from list_bots."},
					"name":       map[string]any{"type": "string"},
					"purpose":    map[string]any{"type": "string"},
					"soul":       map[string]any{"type": "string", "description": "Full replacement role text."},
					"adapterId":  map[string]any{"type": "string"},
					"color":      map[string]any{"type": "string"},
					"icon":       map[string]any{"type": "string"},
					"showBubble": map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "job_report",
			Description: "Report the outcome of your job to the bot that dispatched it, and end the job.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"summary"},
				"properties": map[string]any{
					"summary": map[string]any{"type": "string", "description": "What you found or did."},
					"status":  map[string]any{"type": "string", "description": "done (default) or failed."},
				},
			},
		},
		{
			Name:        "job_ask",
			Description: "Ask your bot for a decision you cannot make yourself, then wait for its reply.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"question"},
				"properties": map[string]any{
					"question": map[string]any{"type": "string"},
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
			Description: "Send a team note, question, answer, or handoff to an active member session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"to", "body"},
				"properties": map[string]any{
					"teamId":    map[string]any{"type": "string"},
					"to":        map[string]any{"type": "string", "description": "Member session id"},
					"body":      map[string]any{"type": "string"},
					"kind":      map[string]any{"type": "string", "description": "note, question, answer, or handoff"},
					"artifacts": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Repo-relative file paths this message refers to."},
				},
			},
		},
		{
			Name:        "team_report",
			Description: "Report progress, final result, or a blocker to whoever you report to (defaults to the lead). Reporting result marks your seat done; blocked marks it blocked.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"kind", "body"},
				"properties": map[string]any{
					"teamId":    map[string]any{"type": "string"},
					"kind":      map[string]any{"type": "string", "description": "progress, result, or blocked"},
					"body":      map[string]any{"type": "string"},
					"artifacts": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Repo-relative files changed or referenced."},
				},
			},
		},
		{
			Name:        "team_interrupt",
			Description: "Lead-only: stop an active teammate mid-turn and redirect them with a reason.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"memberId", "reason"},
				"properties": map[string]any{
					"teamId":   map[string]any{"type": "string"},
					"memberId": map[string]any{"type": "string", "description": "Member session id from team_roster."},
					"reason":   map[string]any{"type": "string", "description": "Why they were stopped and what to do instead."},
				},
			},
		},
		{
			Name:        "team_dismiss",
			Description: "Lead-only: release a teammate whose work is done. Their live session stops and becomes read-only while staying readable in the team panel.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"memberId"},
				"properties": map[string]any{
					"teamId":   map[string]any{"type": "string"},
					"memberId": map[string]any{"type": "string", "description": "Member session id from team_roster."},
					"reason":   map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "team_update_plan",
			Description: "Lead-only: update the team's standing plan, brief, or active/paused status.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"teamId": map[string]any{"type": "string"},
					"plan":   map[string]any{"type": "string", "description": "Updated plan text visible to the team."},
					"brief":  map[string]any{"type": "string", "description": "Optional updated brief."},
					"status": map[string]any{"type": "string", "description": "Optional status: active or paused."},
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
	case "bot_jobs":
		out, err := host.BotJobs(caller, args)
		return out, err, true
	case "bot_message_job":
		out, err := host.BotMessageJob(caller, args)
		return out, err, true
	case "bot_sessions":
		out, err := host.BotSessions(caller, args)
		return out, err, true
	case "bot_roster":
		out, err := host.BotRoster(caller, args)
		return out, err, true
	case "bot_tell":
		out, err := host.BotTell(caller, args)
		return out, err, true
	case "bot_remember":
		out, err := host.BotRemember(caller, args)
		return out, err, true
	case "bot_read_memory":
		out, err := host.BotReadMemory(caller, args)
		return out, err, true
	case "bot_write_memory":
		out, err := host.BotWriteMemory(caller, args)
		return out, err, true
	case "bot_save_note":
		out, err := host.BotSaveNote(caller, args)
		return out, err, true
	case "bot_delete_note":
		out, err := host.BotDeleteNote(caller, args)
		return out, err, true
	case "bot_express":
		out, err := host.BotExpress(caller, args)
		return out, err, true
	case "bot_answer_session":
		out, err := host.BotAnswerSession(caller, args)
		return out, err, true
	case "bot_cancel_job":
		out, err := host.BotCancelJob(caller, args)
		return out, err, true
	case "bot_unfollow_session":
		out, err := host.BotUnfollowSession(caller, args)
		return out, err, true
	case "ask_bot":
		out, err := host.AskBot(caller, args)
		return out, err, true
	case "create_bot":
		out, err := host.CreateBot(caller, args)
		return out, err, true
	case "update_bot":
		out, err := host.UpdateBot(caller, args)
		return out, err, true
	case "job_report":
		out, err := host.JobReport(caller, args)
		return out, err, true
	case "job_ask":
		out, err := host.JobAsk(caller, args)
		return out, err, true
	case "team_roster":
		out, err := host.TeamRoster(caller, args)
		return out, err, true
	case "team_message":
		out, err := host.TeamMessage(caller, args)
		return out, err, true
	case "team_report":
		out, err := host.TeamReport(caller, args)
		return out, err, true
	case "team_interrupt":
		out, err := host.TeamInterrupt(caller, args)
		return out, err, true
	case "team_dismiss":
		out, err := host.TeamDismiss(caller, args)
		return out, err, true
	case "team_update_plan":
		out, err := host.TeamUpdatePlan(caller, args)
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
