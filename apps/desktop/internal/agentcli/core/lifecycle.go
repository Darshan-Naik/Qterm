package core

import "qterm/internal/activity"

// lifecycleKinds is what each hook says about the agent's own state, for
// internal/activity. Hooks that say more than their name (a notification's
// type, a stop's reason) are read in lifecycleEvent.
var lifecycleKinds = map[string]activity.Kind{
	"session_start":      activity.SessionStart,
	"session_end":        activity.SessionEnd,
	"user_prompt":        activity.Prompt,
	"before_agent":       activity.Prompt,
	"before_model":       activity.Step,
	"pre_invocation":     activity.Step,
	"stop":               activity.TurnEnd,
	"after_agent":        activity.TurnEnd,
	"stop_failure":       activity.TurnFailed,
	"stop_cancelled":     activity.Interrupted,
	"permission":         activity.Blocked,
	"elicitation":        activity.Blocked,
	"request_user_input": activity.Blocked,
	"pre_tool":           activity.ToolStart,
	"before_tool":        activity.ToolStart,
	"post_tool":          activity.ToolEnd,
	"after_tool":         activity.ToolEnd,
	"post_invocation":    activity.ToolEnd,
	"post_tool_batch":    activity.ToolsEnd,
	"subagent_start":     activity.AgentStart,
	"subagent_stop":      activity.AgentEnd,
	"pre_compact":        activity.CompactStart,
	"post_compact":       activity.CompactEnd,
}

// lifecycleEvent reads the hook as an activity event; nil when it says nothing
// about what the agent is doing. state is the status word ParseHook gave it.
func lifecycleEvent(in ParseInput, state string) *activity.Event {
	name := normalizeEvent(in.Event)
	ev := activity.Event{Kind: lifecycleKinds[name], Doing: doingOf(state)}
	switch name {
	case "notification":
		nType := FirstString(in.Raw, "notification_type", "notificationType")
		ev.Kind, ev.Ask = notificationKind(nType), notificationAsk(nType)
	case "permission":
		ev.Ask = activity.AskApproval
		if isRequestUserInputTool(in.Raw) {
			// Some CLIs ask leave for the tool that asks the question.
			ev.Ask = activity.AskQuestion
		}
	case "elicitation", "request_user_input":
		ev.Ask = activity.AskQuestion
	case "stop", "after_agent":
		ev.Kind = stopKind(FirstString(in.Raw, "status", "stop_reason", "reason"))
	}
	if ev.Kind == "" {
		return nil
	}
	switch ev.Kind {
	case activity.ToolStart:
		ev.BackgroundShell = isShellTool(compactHookName(toolNameFromRaw(in.Raw))) &&
			(startsInBackground(in.Raw) || startsInBackground(toolInput(in.Raw)))
		if state == string(activity.StatusActionRequired) {
			// The tool is the question.
			ev.Kind, ev.Ask = activity.Blocked, activity.AskQuestion
		}
	case activity.TurnEnd, activity.Interrupted:
		ev.Tasks = tasksLeft(in.Raw)
	}
	ev.Tool = toolNameFromRaw(in.Raw)
	ev.ToolID = FirstString(in.Raw, "tool_use_id", "toolUseId", "tool_call_id", "toolCallId")
	ev.AgentID = FirstString(in.Raw, "agent_id", "agentId", "subagent_id", "subagentId")
	return &ev
}

// doingOf keeps the words that describe work under way.
func doingOf(state string) activity.Status {
	switch s := activity.Status(state); s {
	case activity.StatusNone, activity.StatusIdle, activity.StatusActionRequired, activity.StatusTaskComplete:
		return ""
	default:
		return s
	}
}

// notificationKind reads what a notification means for the user. A type that
// isn't listed (signed in, say) is ambient.
func notificationKind(nType string) activity.Kind {
	if isNeedsInputNotification(nType) {
		return activity.Blocked
	}
	switch compactHookName(nType) {
	case "agent_completed":
		return activity.TurnEnd
	case "elicitation_complete":
		return activity.Answered
	case "idle_prompt", "idle":
		return activity.TurnReminder
	}
	return ""
}

// notificationAsk is why a notification that needs the user was sent.
func notificationAsk(nType string) activity.Ask {
	switch compactHookName(nType) {
	case "permission_prompt", "tool_permission", "toolpermission":
		return activity.AskApproval
	case "elicitation_dialog", "request_user_input":
		return activity.AskQuestion
	case "elicitation_url_dialog":
		return activity.AskLink
	case "quota_auto_resume_stale":
		return activity.AskResume
	case "quota_auto_resume_disabled":
		return activity.AskRestart
	case "agent_needs_input":
		return activity.AskInput
	}
	return ""
}

// stopKind tells a finished turn from one stopped or broken off, for the
// agents whose stop hook says which.
func stopKind(status string) activity.Kind {
	switch compactHookName(status) {
	case "aborted", "cancelled", "canceled", "interrupted":
		return activity.Interrupted
	case "error", "failed":
		return activity.TurnFailed
	}
	return activity.TurnEnd
}

func startsInBackground(m map[string]any) bool {
	return truthy(m, "run_in_background", "is_background", "background")
}

// tasksLeft counts what a stop hook lists as still running; nil when the agent
// doesn't list it.
func tasksLeft(raw map[string]any) *activity.Tasks {
	list, ok := raw["background_tasks"].([]any)
	if !ok {
		return nil
	}
	tasks := &activity.Tasks{Total: len(list)}
	for _, entry := range list {
		m, _ := entry.(map[string]any)
		switch FirstString(m, "type") {
		case "subagent":
			tasks.Agents++
		case "shell":
			tasks.Shells++
		}
	}
	return tasks
}

// ToolDoing is the status word for a tool at work, by its name.
func ToolDoing(tool string) activity.Status {
	if tool == "" {
		return activity.StatusThinking
	}
	name := compactHookName(tool)
	switch name {
	case "agent", "task", "subagent":
		return activity.StatusBackground
	}
	return activity.Status(classifyToolName(name))
}
