package control

import (
	"fmt"
	"strings"
)

const maxAgentSessions = 16

// ToolsForCaller returns the control tools available to a session.
func ToolsForCaller(callerSessionID string) []Tool {
	_ = callerSessionID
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
					"projectId": map[string]any{"type": "string"},
					"name":      map[string]any{"type": "string"},
					"adapterId": map[string]any{"type": "string"},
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
			Name:        "rename_session",
			Description: "Rename a session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"sessionId", "name"},
				"properties": map[string]any{
					"sessionId": map[string]any{"type": "string"},
					"name":      map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "read_handoff",
			Description: "Read a hand-off blob the app prepared for this session.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"id"},
				"properties": map[string]any{
					"id": map[string]any{"type": "string"},
				},
			},
		},
		{
			Name:        "notify_user",
			Description: "Show a notification to the user.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"title": map[string]any{"type": "string"},
					"body":  map[string]any{"type": "string"},
					"focus": map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Name:        "browser_open",
			Description: "Open a page in Qterm’s browser surface (system browser) and track a tab the user can see. Returns tabId for other browser tools.",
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
			Description: "Close a tracked browser tab.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"tabId"},
				"properties": map[string]any{
					"tabId": map[string]any{"type": "string"},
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
					"name":         map[string]any{"type": "string"},
					"prompt":       map[string]any{"type": "string"},
					"projectId":    map[string]any{"type": "string"},
					"everyMinutes": map[string]any{"type": "number"},
					"cron":         map[string]any{"type": "string"},
					"adapterId":    map[string]any{"type": "string"},
					"session":      map[string]any{"type": "string", "description": "same or fresh"},
					"notify":       map[string]any{"type": "string", "description": "always, on-alert, or never"},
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
					"enabled":      map[string]any{"type": "boolean"},
					"notify":       map[string]any{"type": "string"},
					"session":      map[string]any{"type": "string"},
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
	}
}

// RunTool dispatches one tool call.
func RunTool(host Host, tool, caller string, args map[string]any) (any, error) {
	if host == nil {
		return nil, Fail("Control plane is not ready.")
	}
	if strings.TrimSpace(caller) == "" {
		return nil, Fail("No caller session.")
	}
	if args == nil {
		args = map[string]any{}
	}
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
	case "rename_session":
		sid, _ := args["sessionId"].(string)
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
		focus, _ := args["focus"].(bool)
		return map[string]any{"ok": true}, host.NotifyUser(caller, title, body, focus)
	case "browser_open":
		return host.BrowserOpen(caller, args)
	case "browser_list_tabs":
		return host.BrowserListTabs(caller, args)
	case "browser_navigate":
		return host.BrowserNavigate(caller, args)
	case "browser_close":
		return host.BrowserClose(caller, args)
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
	default:
		return nil, Fail(fmt.Sprintf("Unknown tool %q.", tool))
	}
}

// MaxAgentSessions is the spawn cap per project tree.
func MaxAgentSessions() int { return maxAgentSessions }
