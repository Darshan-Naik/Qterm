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
		allTools = append(allTools, scheduleTools()...)
		allTools = append(allTools, delegationTools()...)
		allTools = append(allTools, manageTools()...)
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
			Description: "List the projects open in the app: id, name, folder and colour. isCallerProject marks the one you run in. Worktrees belong to their project: use list_worktrees for those.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "list_sessions",
			Description: "List agent sessions across the app with their live status: whether each is working, blocked waiting for a human, or idle. Each carries a link: markdown that opens it in the app, to put in your reply wherever you name it. isCaller marks you.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Limit to one project. Omit for every project."},
				},
			},
		},
		{
			Name:        "spawn_session",
			Description: "Start a new agent session anywhere: in any project open in the app (see list_projects), or in any folder on disk by path, which is opened as a project if it is not one yet. Optionally give it a first prompt. It is either your sub-session (nested under you, closed when you are) or a top-level session of the project that outlives you; set subSession to choose. Make it a sub-session when it is a helper for your own work, and top-level when the user asks for a session of their own. Use it for a session the user asked for or will take over. For work you want the result of, use delegate_task instead: it reports back to you. The result carries a link: markdown that opens the session in the app. Put it in your reply wherever you name the session.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId":  map[string]any{"type": "string", "description": "Project to run in, from list_projects. Defaults to your own."},
					"path":       map[string]any{"type": "string", "description": "Folder to run in instead of projectId, for one that is not open in the app. Absolute, ~/…, or relative to your directory."},
					"cwd":        map[string]any{"type": "string", "description": "Folder inside the project to run in, such as a worktree from create_worktree. Defaults to the project's own."},
					"name":       map[string]any{"type": "string", "description": "Name for the session, shown in the app."},
					"prompt":     map[string]any{"type": "string", "description": "First prompt, sent once the agent is up. Omit to leave the session idle."},
					"adapterId":  map[string]any{"type": "string", "description": "Agent to run. Defaults to the one you run under, then the app's default agent."},
					"view":       map[string]any{"type": "string", "description": "cli or chat. Defaults to chat when you are in one."},
					"extraArgs":  map[string]any{"type": "string", "description": "Extra flags for the agent's CLI, for a session in the cli view. To continue a past conversation use reopen_session, not a resume flag."},
					"subSession": map[string]any{"type": "boolean", "description": "True: nested under you and closed with you. False: a top-level session that outlives you. Defaults to true in your own project, false elsewhere."},
				},
			},
		},
		{
			Name:        "send_prompt",
			Description: "Send a prompt to any other agent session. If the user is part-way through typing there, it goes around their draft, never into it. The call returns straight away: use list_sessions or read_session_output to see what came of it.",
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
			Description: "Close any other session and every sub-session under it, stopping their agents and taking them off the list. For one of the user's, archive_session keeps it to come back to. A bot, or an orchestrator's session, is stopped and keeps its conversation.",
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
			Description: "Move a session (by default your own) into another project or a worktree, keeping its conversation. For a branch of your own in this project, switch_to_worktree does it in one step. The move happens when its current turn ends: the agent restarts in the new folder on the same conversation and is prompted to continue. If you move yourself, end your turn right after calling this.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Project to move into (see list_projects). Leave out when cwd says it."},
					"cwd":       map[string]any{"type": "string", "description": "Folder to run in, such as a worktree from create_worktree. Defaults to the project's own."},
					"sessionId": map[string]any{"type": "string", "description": "Session to move. Defaults to your own."},
					"prompt":    map[string]any{"type": "string", "description": "What to do once it runs in the new place. Defaults to continuing the work."},
				},
			},
		},
		{
			Name:        "switch_to_worktree",
			Description: "Move your own session onto a branch of its own, in its own git worktree, keeping this conversation. Use it whenever your work should not touch the checkout you are in: someone else is working there, the change is risky or long, or the user wants it on a separate branch. It makes the worktree (or goes to the one that has the branch already) and restarts you there when this turn ends, prompted to continue, so call it last and end your turn. Uncommitted changes stay behind in the old checkout; the result says so when there are any. If you lead an orchestrator, your whole team moves with you.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"branch"},
				"properties": map[string]any{
					"branch": map[string]any{"type": "string", "description": "Branch to work on. Created from the current HEAD if it does not exist."},
					"prompt": map[string]any{"type": "string", "description": "What to do once you are there. Defaults to continuing the work."},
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
			Description: "Read a hand-off blob the app prepared for this session (such as a conversation hand-off, review notes, or failing check details). Omit id to read the most recent hand-off.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id": map[string]any{"type": "string", "description": "Hand-off id named in the prompt. Omit for the latest."},
				},
			},
		},
		{
			Name:        "notify_user",
			Description: "Send the user a desktop notification. Use it when you need a person and cannot continue, not to report routine progress, which they can already see in the app.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"title":   map[string]any{"type": "string"},
					"body":    map[string]any{"type": "string", "description": "What you need from them. One line."},
					"message": map[string]any{"type": "string", "description": "Alias for body."},
					"focus":   map[string]any{"type": "boolean", "description": "Also bring the app forward on your session. Only when the user asked for that."},
				},
			},
		},
		{
			Name:        "update_plan",
			Description: "Show the user your plan for this piece of work as a checklist in the conversation, and keep it current. Use it for work with three or more distinct steps; skip it for a quick answer or a single change. Call it once with items to set the plan: short imperative steps, exactly one in_progress (the one you are starting) and the rest pending. Each time you finish a step, call it with advance: true, which marks the step in progress completed and starts the next. Send items again only when the plan itself changes. Finish the last step before your final reply, and do not repeat the plan in your reply: the user can already see it.",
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
			Description: "End a turn that leaves the user with a decision: show a next-step box under your reply with the question and a button for each answer you expect. Call it at most once, as the last tool call of the turn, and only when something is genuinely pending: a choice between approaches, a go-ahead for the next phase, permission for something risky. Skip it when the work is simply done. recap is two or three plain sentences on what is now true and where things stand (what changed, what did not, what is unverified). ask is the one question. actions are one to three short button labels answering it, the one you recommend first; clicking a button sends its label back to you as the user's reply. Then write your closing message as usual: the box asks the question, so do not repeat it there.",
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
			Description: "Keep a session on your list, for list_followed to show how it stands.",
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
			Description: "Take a session off that list.",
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
			Description: "The sessions on your follow list, with their live status.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "wait_session",
			Description: "Wait for a session to get somewhere, and return how it stands. Not for a task from delegate_task, whose result comes to you by itself.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"until":     map[string]any{"type": "string", "enum": []any{"idle", "awaiting", "working", "dead"}, "description": "idle: its turn is over. awaiting: it is blocked on a human. working: a turn is going. dead: it stopped running. Omit for any change."},
					"timeoutMs": map[string]any{"type": "number", "description": "How long to wait at most. Default 30000."},
				},
			},
		},
		{
			Name:        "read_session_output",
			Description: "Read the tail of another session, to check on progress or see why one is stuck. A session in the chat view comes back as its conversation in plain text: what was asked, what the agent replied, and a line per step it took. One in a terminal comes back as its output. A bot's conversation and its workers' can be read the same way.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"maxChars":  map[string]any{"type": "number", "description": "Trailing characters to return. Default 4000, at most 100000."},
					"before":    map[string]any{"type": "number", "description": "Chat view only: read further back, ending at this position. Pass the start of the last answer to page towards the beginning."},
				},
			},
		},
		{
			Name:        "list_worktrees",
			Description: "List a project's git worktrees as git reports them, the main checkout first: each path and the branch in it. With review, also what became of each and what removing it would lose, for clearing out old ones.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Defaults to your own."},
					"review":    map[string]any{"type": "boolean", "description": "Adds state (merged, unchanged, inactive or active), keeps (what would be lost or is in the way) and lastActive. Default false."},
				},
			},
		},
		{
			Name:        "suggest_worktree",
			Description: "Suggest a free branch name and folder for a new worktree of a project.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Defaults to your own."},
				},
			},
		},
		{
			Name:        "create_worktree",
			Description: "Create a git worktree for a branch, so a parallel line of work has its own checkout instead of switching branches under a running session. An existing branch is checked out; a new one is made from the current HEAD, or from commitish. Shares what the project shares with its worktrees and runs its setup script. Start work in it with spawn_session and cwd, or move your own work to a branch in one step with switch_to_worktree.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Project to add it to. Defaults to your own."},
					"branch":    map[string]any{"type": "string", "description": "Branch to check out in it. Omit for a suggested new one."},
					"path":      map[string]any{"type": "string", "description": "Where to put it. Defaults to the project's worktree folder."},
					"commitish": map[string]any{"type": "string", "description": "What a new branch starts from. Defaults to HEAD."},
					"runSetup":  map[string]any{"type": "boolean", "description": "Default true."},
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
					"projectId": map[string]any{"type": "string", "description": "The project it is a worktree of. Defaults to your own."},
					"path":      map[string]any{"type": "string", "description": "Its folder, from list_worktrees."},
				},
			},
		},
		{
			Name:        "list_bots",
			Description: "The user's bots: standing agents, each with a role of its own, that hand work to workers. Shows what each is for and how many jobs it has going. Look here when something is a bot's kind of work, or before creating a bot that may already exist.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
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
			Name:        "list_orchestrators",
			Description: "The orchestrators in the app: each with its project, how it stands, its team, and its summary once it ended. get_orchestrator says what each member is doing now.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"projectId": map[string]any{"type": "string", "description": "Limit to one project. Omit for every project."},
					"archived":  map[string]any{"type": "boolean", "description": "The archived ones instead. Defaults to false."},
				},
			},
		},
		{
			Name:        "get_orchestrator",
			Description: "One orchestrator with its team, and what each member is doing now.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"orchestratorId"},
				"properties": map[string]any{
					"orchestratorId": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "set_orchestrator_member_state",
			Description: "Set a team member state (active, waiting, done, dismissed).",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"orchestratorId", "sessionId", "state"},
				"properties": map[string]any{
					"orchestratorId": map[string]any{"type": "string"},
					"sessionId":      map[string]any{"type": "string"},
					"state":          map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "send_orchestrator_prompt",
			Description: "Send a prompt to a team member session. Lead callers may address any active member.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"orchestratorId", "sessionId", "prompt"},
				"properties": map[string]any{
					"orchestratorId": map[string]any{"type": "string"},
					"sessionId":      map[string]any{"type": "string"},
					"prompt":         map[string]any{"type": "string"},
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
	tool, args = currentTool(tool, args)
	opts := ToolOpts{ComputerUse: host.ComputerUseEnabled()}
	if !Visible(c, tool, opts) {
		if isComputerTool(tool) {
			return nil, Fail("Computer use is off. The user can turn it on under Settings > Permissions.")
		}
		return nil, Fail(fmt.Sprintf("%q is not available to this session.", tool))
	}
	out, err := runTool(host, tool, c.SessionID, args)
	if err != nil {
		return nil, err
	}
	return withBrowserWarning(host, tool, c.SessionID, args, out), nil
}

func runTool(host Host, tool, caller string, args map[string]any) (any, error) {
	switch tool {
	case "list_projects":
		return host.ListProjects(caller), nil
	case "list_sessions":
		projectID, _ := args["projectId"].(string)
		return host.ListSessions(caller, strings.TrimSpace(projectID))
	case "spawn_session":
		view, err := host.SpawnSession(caller, args)
		if err != nil {
			return nil, err
		}
		return view, nil
	case "list_agents":
		return host.ListAgents(caller, args)
	case "delegate_task":
		return host.DelegateTask(caller, args)
	case "become_orchestrator":
		return host.BecomeOrchestrator(caller, args)
	case "reassign_task":
		return host.ReassignTask(caller, args)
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
	case "switch_to_worktree":
		return host.SwitchToWorktree(caller, args)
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
		return host.NotifyUser(caller, title, body, focus)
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
	case "list_schedules":
		return host.SchedulesList(caller, args)
	case "create_schedule":
		return host.SchedulesCreate(caller, args)
	case "update_schedule":
		return host.SchedulesUpdate(caller, args)
	case "delete_schedule":
		return host.SchedulesDelete(caller, args)
	case "run_schedule":
		return host.SchedulesRunNow(caller, args)
	case "cancel_schedule_run":
		return host.SchedulesCancel(caller, args)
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
	case "bot_follow_session":
		return host.BotFollowSession(caller, args)
	case "list_orchestrators":
		return host.ListOrchestrators(caller, args)
	case "get_orchestrator":
		return host.GetOrchestrator(caller, args)
	case "set_orchestrator_member_state":
		return host.SetOrchestratorMemberState(caller, args)
	case "send_orchestrator_prompt":
		return host.SendOrchestratorPrompt(caller, args)
	default:
		if out, err, ok := runTerminalTool(host, tool, caller, args); ok {
			return out, err
		}
		if out, err, ok := runManageTool(host, tool, caller, args); ok {
			return out, err
		}
		if out, err, ok := runDeepenTool(host, tool, caller, args); ok {
			return out, err
		}
		if isComputerTool(tool) {
			return host.ComputerCall(caller, computerMethod(tool), args)
		}
		if strings.HasPrefix(tool, extensionToolPrefix) {
			return host.RunExtensionAgentTool(caller, tool, args)
		}
		return nil, Fail(fmt.Sprintf("Unknown tool %q.", tool))
	}
}

// MaxAgentSessions is the spawn cap per project tree.
func MaxAgentSessions() int { return maxAgentSessions }
