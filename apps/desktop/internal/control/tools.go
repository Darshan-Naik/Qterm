package control

import (
	"fmt"
	"strings"
	"sync"
)

const maxAgentSessions = 16

var (
	allToolsOnce sync.Once
	allTools     []Tool
)

// builtinTools is every tool the app defines, before any caller filtering.
// Built once: the definitions are static.
func builtinTools() []Tool {
	allToolsOnce.Do(func() {
		allTools = append(allTools, coreTools()...)
		allTools = append(allTools, terminalTools()...)
		allTools = append(allTools, deepenTools()...)
		allTools = append(allTools, computerTools()...)
	})
	return allTools
}

// ToolsForCaller returns the app's tools the caller may see. Computer tools
// appear only with opts.ComputerUse (the user switched it on and the helper is
// present).
func ToolsForCaller(c Caller, opts ToolOpts) []Tool {
	all := builtinTools()
	out := make([]Tool, 0, len(all))
	for _, t := range all {
		if Visible(c, t.Name, opts) {
			out = append(out, t)
		}
	}
	return out
}

func coreTools() []Tool {
	return []Tool{
		{
			Name:        "list_projects",
			Description: "List projects open in Qterm.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "list_sessions",
			Description: "List agent sessions the caller can see, with live status.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "spawn_session",
			Description: "Start a new agent session. Optional prompt is delivered once it is up.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Project to run in. Defaults to your own."},
					"name":      map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string", "description": "Agent to run. Defaults to the one you run under, then the app's default agent."},
					"view":      map[string]any{"type": "string", "description": "cli or chat"},
					"prompt":    map[string]any{"type": "string"},
					"cwd":       map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "send_prompt",
			Description: "Send a prompt to a session the caller owns or spawned.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId", "prompt"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"prompt":    map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "interrupt_session",
			Description: "Interrupt the turn in progress in a session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "close_session",
			Description: "Close a session the caller spawned.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "move_session",
			Description: "Move a session (by default your own) into another project, keeping its conversation. The move happens when its current turn ends: the agent restarts in the new folder on the same conversation and is prompted to continue. If you move yourself, end your turn right after calling this.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"projectId"},
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Project to move into (see list_projects)."},
					"sessionId": map[string]any{"type": "string", "description": "Session to move. Defaults to your own."},
					"prompt":    map[string]any{"type": "string", "description": "What to do once it runs in the new place. Defaults to continuing the work."},
				},
			},
		},
		{
			Name:        "rename_session",
			Description: "Rename a session (defaults to your own).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"name"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string", "description": "Session to rename. Defaults to your own."},
					"name":      map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "read_handoff",
			Description: "Read a hand-off blob the app prepared for this session. Omit id to read the most recent hand-off.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id": map[string]any{"type": "string", "description": "Hand-off id named in the prompt. Omit for the latest."},
				},
			},
		},
		{
			Name:        "notify_user",
			Description: "Show a notification to the user.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"title":   map[string]any{"type": "string"},
					"body":    map[string]any{"type": "string"},
					"message": map[string]any{"type": "string", "description": "Alias for body."},
					"focus":   map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "update_plan",
			Description: "Show your plan for this piece of work as a live checklist in the chat, and keep it updated. Call with items (short imperative steps, one in_progress and the rest pending) to set or replace the plan, or with advance: true to mark the current step completed and start the next.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"items": map[string]any{
						"type":        "array",
						"description": "The full ordered plan (at most 20 steps). Replaces any existing plan.",
						"items": map[string]any{
							"type":     "object",
							"required": []any{"content", "status"},
							"properties": map[string]any{
								"content": map[string]any{"type": "string", "description": "The step, in a few words."},
								"status":  map[string]any{"type": "string", "enum": []any{"pending", "in_progress", "completed"}},
							},
						},
					},
					"advance": map[string]any{
						"type":        "boolean",
						"description": "true to mark the in_progress step completed and start the next pending step.",
					},
				},
			},
		},
		{
			Name:        "wrap_up",
			Description: "End a turn that leaves the user with a decision by showing a next-step card with a recap, one question, and up to three quick-reply buttons. Skip when the work is simply done.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"recap", "ask"},
				"properties": map[string]any{
					"recap": map[string]any{"type": "string", "description": "Where things stand in two or three sentences."},
					"ask":   map[string]any{"type": "string", "description": "The one question for the user."},
					"actions": map[string]any{
						"type":        "array",
						"description": "Up to 3 short answer buttons, recommended first.",
						"items": map[string]any{
							"type":     "object",
							"required": []any{"label"},
							"properties": map[string]any{
								"label": map[string]any{"type": "string", "description": "Short reply text."},
							},
						},
					},
				},
			},
		},
		{
			Name:        "browser_open",
			Description: "Open a page in Qterm’s in-app browser webview and track a tab the user can see. Returns tabId for other browser tools.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"url"},
				"properties": map[string]any{
					"url":       map[string]any{"type": "string"},
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "browser_list_tabs",
			Description: "List open browser tabs.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "browser_navigate",
			Description: "Navigate an existing browser tab to a new URL.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId", "url"},
				"properties": map[string]any{
					"tabId": map[string]any{"type": "string"},
					"url":   map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "browser_close",
			Description: "Close a tracked browser tab and its webview.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId"},
				"properties": map[string]any{
					"tabId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "browser_snapshot",
			Description: "Capture a compact accessibility-style snapshot of an in-app browser tab (url, title, text, interactive nodes with refs).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId"},
				"properties": map[string]any{
					"tabId":    map[string]any{"type": "string"},
					"maxNodes": map[string]any{"type": "number"},
					"maxText":  map[string]any{"type": "number"},
				},
			},
		},
		{
			Name:        "browser_act",
			Description: "Act on an in-app browser tab. Kinds: click, type, press, scroll, select. Prefer ref from browser_snapshot; selector works as a fallback.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId", "kind"},
				"properties": map[string]any{
					"tabId":    map[string]any{"type": "string"},
					"kind":     map[string]any{"type": "string"},
					"ref":      map[string]any{"type": "string"},
					"selector": map[string]any{"type": "string"},
					"text":     map[string]any{"type": "string"},
					"key":      map[string]any{"type": "string"},
					"deltaX":   map[string]any{"type": "number"},
					"deltaY":   map[string]any{"type": "number"},
					"clear":    map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "browser_annotate",
			Description: "Draw a labeled mark on an in-app browser element, or clear marks when clear=true with no target.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId"},
				"properties": map[string]any{
					"tabId":    map[string]any{"type": "string"},
					"ref":      map[string]any{"type": "string"},
					"selector": map[string]any{"type": "string"},
					"label":    map[string]any{"type": "string"},
					"color":    map[string]any{"type": "string"},
					"clear":    map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "automations_list",
			Description: "List scheduled automations the user can see.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "automations_create",
			Description: "Create a scheduled prompt the app will deliver. Prefer everyMinutes or a five-field cron expression.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"name", "prompt"},
				"properties": map[string]any{
					"name":          map[string]any{"type": "string"},
					"prompt":        map[string]any{"type": "string"},
					"projectId":     map[string]any{"type": "string"},
					"everyMinutes":  map[string]any{"type": "number"},
					"cron":          map[string]any{"type": "string"},
					"adapterId":     map[string]any{"type": "string"},
					"session":       map[string]any{"type": "string", "description": "same or fresh"},
					"notify":        map[string]any{"type": "string", "description": "always, on-alert, or never"},
					"expiresInDays": map[string]any{"type": "number"},
				},
			},
		},
		{
			Name:        "automations_update",
			Description: "Update or pause an automation.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"automationId"},
				"properties": map[string]any{
					"automationId": map[string]any{"type": "string"},
					"name":         map[string]any{"type": "string"},
					"prompt":       map[string]any{"type": "string"},
					"everyMinutes": map[string]any{"type": "number"},
					"cron":         map[string]any{"type": "string"},
					"enabled":       map[string]any{"type": "boolean"},
					"notify":        map[string]any{"type": "string"},
					"session":       map[string]any{"type": "string"},
					"expiresInDays": map[string]any{"type": "number"},
				},
			},
		},
		{
			Name:        "automations_delete",
			Description: "Delete an automation.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"automationId"},
				"properties": map[string]any{
					"automationId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "automations_run_now",
			Description: "Run an automation immediately.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"automationId"},
				"properties": map[string]any{
					"automationId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "automations_cancel",
			Description: "Stop an in-flight run for an automation.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"automationId"},
				"properties": map[string]any{
					"automationId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "get_session_status",
			Description: "Live status for one session (alive, working, awaiting input, current tool).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "follow_session",
			Description: "Start watching a session so list_followed and wait_session can track it. Bot callers also persist the follow.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "unfollow_session",
			Description: "Stop watching a session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "list_followed",
			Description: "List sessions this caller is following, with live status.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "wait_session",
			Description: "Block until a session status changes. until may be idle, awaiting, working, dead, or omit for any change.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"until":     map[string]any{"type": "string"},
					"timeoutMs": map[string]any{"type": "number"},
				},
			},
		},
		{
			Name:        "read_session_output",
			Description: "Read the end of a session as plain text: its conversation when it is a chat, its terminal output otherwise.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"maxChars": map[string]any{
						"type": "number", "description": "How many trailing characters to return. Default 4000, max 20000.",
					},
					"before": map[string]any{
						"type":        "number",
						"description": "Chats only: read further back, ending at this position. Pass the `start` of the last answer to page towards the beginning.",
					},
				},
			},
		},
		{
			Name:        "list_worktrees",
			Description: "List git worktrees for a project.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "suggest_worktree",
			Description: "Suggest a free branch name and path under .worktree/ for a project.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "create_worktree",
			Description: "Create a linked worktree. Uses the project's shared links and setup script when present.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
					"branch":    map[string]any{"type": "string"},
					"path":      map[string]any{"type": "string"},
					"commitish": map[string]any{"type": "string"},
					"runSetup":  map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "remove_worktree",
			Description: "Remove a linked worktree by path. The project's cleanup script runs first, then sessions and terminals open in it are closed. Refuses the main checkout, and a worktree with uncommitted or untracked work.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"path"},
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
					"path":      map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "list_bots",
			Description: "List standing bots and which sessions they follow.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "list_bot_jobs",
			Description: "List bot worker jobs. Pass botId to filter, or omit when the caller is a bot.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"botId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "attach_bot_job",
			Description: "Attach a session as a bot worker job the bot can drive and follow.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"botId":     map[string]any{"type": "string"},
					"sessionId": map[string]any{"type": "string"},
					"title":     map[string]any{"type": "string"},
					"brief":     map[string]any{"type": "string"},
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "update_bot_job",
			Description: "Update a bot job status, question, or result.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"jobId"},
				"properties": map[string]any{
					"jobId":    map[string]any{"type": "string"},
					"status":   map[string]any{"type": "string"},
					"question": map[string]any{"type": "string"},
					"result":   map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "bot_follow_session",
			Description: "Have the caller's bot (or botId) follow a session and keep it in the bot's follow list.",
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
			Name:        "list_teams",
			Description: "List teams with member seats and states.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "get_team",
			Description: "One team with members and each member's live session status.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"teamId"},
				"properties": map[string]any{
					"teamId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "set_team_member_state",
			Description: "Set a team member state (active, waiting, done, dismissed).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"teamId", "sessionId", "state"},
				"properties": map[string]any{
					"teamId":    map[string]any{"type": "string"},
					"sessionId": map[string]any{"type": "string"},
					"state":     map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "send_team_prompt",
			Description: "Send a prompt to a team member session. Lead callers may address any active member.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"teamId", "sessionId", "prompt"},
				"properties": map[string]any{
					"teamId":    map[string]any{"type": "string"},
					"sessionId": map[string]any{"type": "string"},
					"prompt":    map[string]any{"type": "string"},
				},
			},
		},
	}
}

// RunTool dispatches one tool call for the session callerID. What a caller
// may not see it may not run either: a model can call a tool by a name it was
// never shown.
func RunTool(host Host, tool, callerID string, args map[string]any) (any, error) {
	if host == nil {
		return nil, Fail("Control plane is not ready.")
	}
	if strings.TrimSpace(callerID) == "" {
		return nil, Fail("No caller session.")
	}
	c, ok := host.Caller(callerID)
	if !ok {
		return nil, Fail("This session is not known to Qterm. The control tools only work in a session the app started.")
	}
	if args == nil {
		args = map[string]any{}
	}
	opts := ToolOpts{ComputerUse: host.ComputerUseEnabled()}
	if !Visible(c, tool, opts) {
		if isComputerTool(tool) {
			return nil, Fail("Computer use is off. The user can turn it on under Settings > Permissions.")
		}
		return nil, Fail(fmt.Sprintf("%q is not available to this session.", tool))
	}
	caller := c.SessionID
	switch tool {
	case "list_projects":
		return host.ListProjects(), nil
	case "list_sessions":
		return host.ListSessions(caller), nil
	case "spawn_session":
		view, err := host.SpawnSession(caller, args)
		if err != nil {
			return nil, err
		}
		return view, nil
	case "send_prompt":
		sid, _ := args["sessionId"].(string)
		prompt, _ := args["prompt"].(string)
		return map[string]any{"ok": true}, host.SendPrompt(caller, sid, prompt)
	case "interrupt_session":
		sid, _ := args["sessionId"].(string)
		return map[string]any{"ok": true}, host.InterruptSession(caller, sid)
	case "close_session":
		sid, _ := args["sessionId"].(string)
		return map[string]any{"ok": true}, host.CloseSession(caller, sid)
	case "move_session":
		return host.MoveSession(caller, args)
	case "read_terminal_output":
		return host.ReadTerminalOutput(caller, args)
	case "interrupt_terminal":
		return host.InterruptTerminal(caller, args)
	case "close_terminal":
		return host.CloseTerminal(caller, args)
	case "rename_session":
		sid, _ := args["sessionId"].(string)
		if strings.TrimSpace(sid) == "" {
			sid = caller
		}
		name, _ := args["name"].(string)
		return map[string]any{"ok": true}, host.RenameSession(caller, sid, name)
	case "read_handoff":
		id, _ := args["id"].(string)
		content, err := host.ReadHandoff(caller, id)
		if err != nil {
			return nil, err
		}
		return map[string]any{"content": content}, nil
	case "notify_user":
		title, _ := args["title"].(string)
		body, _ := args["body"].(string)
		if strings.TrimSpace(body) == "" {
			body, _ = args["message"].(string)
		}
		focus, _ := args["focus"].(bool)
		return map[string]any{"ok": true}, host.NotifyUser(caller, title, body, focus)
	case "update_plan":
		return host.UpdatePlan(caller, args)
	case "wrap_up":
		return host.WrapUp(caller, args)
	case "browser_open":
		return host.BrowserOpen(caller, args)
	case "browser_list_tabs":
		return host.BrowserListTabs(caller, args)
	case "browser_navigate":
		return host.BrowserNavigate(caller, args)
	case "browser_close":
		return host.BrowserClose(caller, args)
	case "browser_snapshot":
		return host.BrowserSnapshot(caller, args)
	case "browser_act":
		return host.BrowserAct(caller, args)
	case "browser_annotate":
		return host.BrowserAnnotate(caller, args)
	case "automations_list":
		return host.AutomationsList(caller, args)
	case "automations_create":
		return host.AutomationsCreate(caller, args)
	case "automations_update":
		return host.AutomationsUpdate(caller, args)
	case "automations_delete":
		return host.AutomationsDelete(caller, args)
	case "automations_run_now":
		return host.AutomationsRunNow(caller, args)
	case "automations_cancel":
		return host.AutomationsCancel(caller, args)
	case "get_session_status":
		return host.GetSessionStatus(caller, args)
	case "follow_session":
		return host.FollowSession(caller, args)
	case "unfollow_session":
		return host.UnfollowSession(caller, args)
	case "list_followed":
		return host.ListFollowed(caller, args)
	case "wait_session":
		return host.WaitSession(caller, args)
	case "read_session_output":
		return host.ReadSessionOutput(caller, args)
	case "list_worktrees":
		return host.ListWorktrees(caller, args)
	case "suggest_worktree":
		return host.SuggestWorktree(caller, args)
	case "create_worktree":
		return host.CreateWorktree(caller, args)
	case "remove_worktree":
		return host.RemoveWorktree(caller, args)
	case "list_bots":
		return host.ListBots(caller, args)
	case "list_bot_jobs":
		return host.ListBotJobs(caller, args)
	case "attach_bot_job":
		return host.AttachBotJob(caller, args)
	case "update_bot_job":
		return host.UpdateBotJob(caller, args)
	case "bot_follow_session":
		return host.BotFollowSession(caller, args)
	case "list_teams":
		return host.ListTeams(caller, args)
	case "get_team":
		return host.GetTeam(caller, args)
	case "set_team_member_state":
		return host.SetTeamMemberState(caller, args)
	case "send_team_prompt":
		return host.SendTeamPrompt(caller, args)
	default:
		if out, err, ok := runDeepenTool(host, tool, caller, args); ok {
			return out, err
		}
		if isComputerTool(tool) {
			return host.ComputerCall(caller, computerMethod(tool), args)
		}
		if strings.HasPrefix(tool, extensionToolPrefix) {
			return host.RunExtensionAgentTool(tool, args)
		}
		return nil, Fail(fmt.Sprintf("Unknown tool %q.", tool))
	}
}

// MaxAgentSessions is the spawn cap per project tree.
func MaxAgentSessions() int { return maxAgentSessions }
