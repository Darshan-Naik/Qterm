package control

import "fmt"

// AutomationExpiryDays is how long an automation made without an expiry runs;
// filled by the app so the description says the real number.
var AutomationExpiryDays int

func scheduleProps(props map[string]any) map[string]any {
	props["everyMinutes"] = map[string]any{"type": "number", "description": `Run every this many minutes, counted from the last run. For "every 30 minutes" or "hourly".`}
	props["cron"] = map[string]any{"type": "string", "description": `Five-field cron in the user's local time, for wall-clock schedules: "0 9 * * 1-5" is 9:00 AM on weekdays. Give this or everyMinutes, not both.`}
	return props
}

var notifyModes = []any{"on-alert", "always", "never"}

// automationTools put prompts on the app's schedule, including turning the
// caller's own session into the scheduled one.
func automationTools() []Tool {
	automationID := map[string]any{"type": "string", "description": "Automation id from automations_list."}
	only := objectSchema([]string{"automationId"}, map[string]any{"automationId": automationID})
	return []Tool{
		{
			Name:        "automations_list",
			Description: "List the automations (scheduled prompts) across the app, with their schedule, next run and last result.",
			InputSchema: objectSchema(nil, map[string]any{
				"projectId": map[string]any{"type": "string", "description": "Limit to one project. Omit for every project."},
			}),
		},
		{
			Name:        "automations_create",
			Description: `Put a prompt on a schedule: the app sends it to an agent session every N minutes or at set times, until the automation is paused, deleted or expires. Use this, not a timer, loop or cron of your own, whenever the user asks for something to happen repeatedly or on a schedule ("check this every 30 minutes", "every morning at 9"): the app's schedule survives this session closing and the app restarting, and the user can see, pause and edit it. By default it turns THIS session into the scheduled one: each run arrives here as a new prompt, so you keep the context of earlier runs. Write the prompt to stand on its own: it is sent as it is each time, to you or to a session that has never seen this conversation.`,
			InputSchema: objectSchema([]string{"name", "prompt"}, scheduleProps(map[string]any{
				"name":          map[string]any{"type": "string", "description": "Short name, shown in the app."},
				"prompt":        map[string]any{"type": "string", "description": "What to do on each run, in full: what to check, where, what counts as worth reporting, and how to report it."},
				"session":       map[string]any{"type": "string", "enum": []any{"this", "fresh"}, "description": `"this" (default): every run continues in your own session, so each can compare against the last. "fresh": every run starts a new session with no memory of earlier ones; use it when runs are independent.`},
				"notify":        map[string]any{"type": "string", "enum": notifyModes, "description": `"on-alert" (default): the user is only notified when a run calls notify_user. "always": every finished run asks for their attention. "never": runs are silent.`},
				"expiresInDays": map[string]any{"type": "number", "description": fmt.Sprintf("Pause itself after this many days. Defaults to %d. 0 means never.", AutomationExpiryDays)},
				"projectId":     map[string]any{"type": "string", "description": `Project to run in. Defaults to your own. Only for session "fresh".`},
				"adapterId":     map[string]any{"type": "string", "description": `Agent to run. Defaults to yours. Only for session "fresh".`},
			})),
		},
		{
			Name:        "automations_update",
			Description: "Change an automation in place: its prompt, schedule, name, notify mode or expiry, or pause and resume it. Refine a schedule you set up with this rather than deleting it and making another: it keeps its run history.",
			InputSchema: objectSchema([]string{"automationId"}, scheduleProps(map[string]any{
				"automationId":  automationID,
				"name":          map[string]any{"type": "string"},
				"prompt":        map[string]any{"type": "string", "description": "New prompt, in full: it replaces the old one."},
				"enabled":       map[string]any{"type": "boolean", "description": "false pauses it, true resumes it."},
				"session":       map[string]any{"type": "string", "enum": []any{"this", "fresh"}, "description": `"this": runs continue in your own session from now on. "fresh": each starts a new one.`},
				"notify":        map[string]any{"type": "string", "enum": notifyModes, "description": "When runs notify the user."},
				"expiresInDays": map[string]any{"type": "number", "description": "Pause itself this many days from now. 0 means never."},
			})),
		},
		{
			Name:        "automations_delete",
			Description: "Delete an automation and its run history. To stop one for now, pause it with automations_update instead.",
			InputSchema: only,
		},
		{
			Name:        "automations_run_now",
			Description: "Run an automation now, without waiting for its schedule. Not for one that continues in your own session: that prompt would land on top of your current turn, so just do the work.",
			InputSchema: only,
		},
		{
			Name:        "automations_cancel",
			Description: "Stop the run of an automation that is going on now. Its schedule stays.",
			InputSchema: only,
		},
	}
}
