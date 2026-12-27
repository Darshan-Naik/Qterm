package control

import (
	"fmt"
	"maps"
)

// ScheduleExpiryDays is how long a schedule made without an expiry runs;
// filled by the app so the description says the real number.
var ScheduleExpiryDays int

// formerTools are the schedule tools' names from when schedules were called
// automations. A session that began under them may still use one; none is listed.
var formerTools = map[string]string{
	"automations_list":    "list_schedules",
	"automations_create":  "create_schedule",
	"automations_update":  "update_schedule",
	"automations_delete":  "delete_schedule",
	"automations_run_now": "run_schedule",
	"automations_cancel":  "cancel_schedule_run",
}

// currentTool is what a call to a tool's former name asks for today.
func currentTool(tool string, args map[string]any) (string, map[string]any) {
	now, ok := formerTools[tool]
	if !ok {
		return tool, args
	}
	if id, ok := args["automationId"]; ok {
		args = maps.Clone(args)
		args["scheduleId"] = id
		delete(args, "automationId")
	}
	return now, args
}

func timingProps(props map[string]any) map[string]any {
	props["everyMinutes"] = map[string]any{"type": "number", "description": `Run every this many minutes, counted from the last run. For "every 30 minutes" or "hourly".`}
	props["cron"] = map[string]any{"type": "string", "description": `Five-field cron in the user's local time, for wall-clock schedules: "0 9 * * 1-5" is 9:00 AM on weekdays. Give only one of everyMinutes, cron and at.`}
	props["at"] = map[string]any{"type": "string", "description": `Run once, at this moment: an ISO 8601 date and time ("2026-01-04T15:00", the user's local time unless it names a zone). For "at 3 PM", "tomorrow morning", "in two hours".`}
	return props
}

var notifyModes = []any{"on-alert", "always", "never"}

// scheduleTools put a prompt on the app's clock, once or again and again,
// including turning the caller's own session into the scheduled one.
func scheduleTools() []Tool {
	scheduleID := map[string]any{"type": "string", "description": "Schedule id from list_schedules."}
	only := objectSchema([]string{"scheduleId"}, map[string]any{"scheduleId": scheduleID})
	return []Tool{
		{
			Name:        "list_schedules",
			Description: "List the schedules across the app, with when they run, their next run and last result.",
			InputSchema: objectSchema(nil, map[string]any{
				"projectId": map[string]any{"type": "string", "description": "Limit to one project. Omit for every project."},
			}),
		},
		{
			Name:        "create_schedule",
			Description: `Schedule anything in the app: the app sends a prompt to an agent session every N minutes, at set times, or once at a given moment. Use this, never a timer, sleep, loop or cron of your own, whenever something is to happen later or repeatedly ("check this every 30 minutes", "every morning at 9", "remind me at 3", "pick this up again tomorrow", "run the tests tonight in the other repo"). The app keeps the schedule when this session closes or the app restarts, and the user can see, pause and edit it. The prompt can go to THIS session (the default: each run arrives here and you keep the context), to any other session, or to a fresh one in any project; whatever an agent can do with its tools, a scheduled prompt can ask for. Write the prompt to stand on its own: it is sent as it is each time.`,
			InputSchema: objectSchema([]string{"name", "prompt"}, timingProps(map[string]any{
				"name":          map[string]any{"type": "string", "description": "Short name, shown in the app."},
				"prompt":        map[string]any{"type": "string", "description": "What to do on each run, in full: what to check, where, what counts as worth reporting, and how to report it."},
				"session":       map[string]any{"type": "string", "description": `"this" (default): every run continues in your own session, so each can compare against the last. "fresh": every run starts a new session with no memory of earlier ones; use it when runs are independent. Or the id of another session (see list_sessions) to continue in that one.`},
				"notify":        map[string]any{"type": "string", "enum": notifyModes, "description": `"on-alert" (default): the user is only notified when a run calls notify_user. "always": every finished run asks for their attention. "never": runs are silent.`},
				"expiresInDays": map[string]any{"type": "number", "description": fmt.Sprintf(`Pause itself after this many days. Defaults to %d. 0 means never. Not needed with "at".`, ScheduleExpiryDays)},
				"projectId":     map[string]any{"type": "string", "description": `Project to run in. Defaults to your own. Only for session "fresh".`},
				"adapterId":     map[string]any{"type": "string", "description": `Agent to run. Defaults to yours. Only for session "fresh".`},
			})),
		},
		{
			Name:        "update_schedule",
			Description: "Change a schedule in place: its prompt, when it runs, name, notify mode or expiry, or pause and resume it. Refine one you set up with this rather than deleting it and making another: it keeps its run history.",
			InputSchema: objectSchema([]string{"scheduleId"}, timingProps(map[string]any{
				"scheduleId":    scheduleID,
				"name":          map[string]any{"type": "string"},
				"prompt":        map[string]any{"type": "string", "description": "New prompt, in full: it replaces the old one."},
				"enabled":       map[string]any{"type": "boolean", "description": "false pauses it, true resumes it."},
				"session":       map[string]any{"type": "string", "enum": []any{"this", "fresh"}, "description": `"this": runs continue in your own session from now on. "fresh": each starts a new one.`},
				"notify":        map[string]any{"type": "string", "enum": notifyModes, "description": "When runs notify the user."},
				"expiresInDays": map[string]any{"type": "number", "description": "Pause itself this many days from now. 0 means never."},
			})),
		},
		{
			Name:        "delete_schedule",
			Description: "Delete a schedule and its run history. To stop one for now, pause it with update_schedule instead.",
			InputSchema: only,
		},
		{
			Name:        "run_schedule",
			Description: "Run a schedule now, without waiting for its time. Not for one that continues in your own session: that prompt would land on top of your current turn, so just do the work.",
			InputSchema: only,
		},
		{
			Name:        "cancel_schedule_run",
			Description: "Stop the run of a schedule that is going on now. The schedule stays.",
			InputSchema: only,
		},
	}
}
