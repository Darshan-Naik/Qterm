package core

import (
	"testing"

	"qterm/internal/activity"
)

func TestLifecycleEvents(t *testing.T) {
	bash := func(background bool) map[string]any {
		return map[string]any{
			"tool_name": "Bash", "tool_use_id": "t1",
			"tool_input": map[string]any{"command": "sleep 100", "run_in_background": background},
		}
	}
	cases := []struct {
		event string
		raw   map[string]any
		want  activity.Event
	}{
		{"SessionStart", nil, activity.Event{Kind: activity.SessionStart}},
		{"UserPromptSubmit", nil, activity.Event{Kind: activity.Prompt, Doing: activity.StatusThinking}},
		{"PreToolUse", bash(false), activity.Event{
			Kind: activity.ToolStart, Doing: activity.StatusRunning, Tool: "Bash", ToolID: "t1"}},
		{"PreToolUse", bash(true), activity.Event{
			Kind: activity.ToolStart, Doing: activity.StatusBackground, Tool: "Bash", ToolID: "t1", BackgroundShell: true}},
		{"PreToolUse", map[string]any{"tool_name": "AskUserQuestion"}, activity.Event{
			Kind: activity.Blocked, Ask: activity.AskQuestion, Tool: "AskUserQuestion"}},
		{"PermissionRequest", map[string]any{"tool_name": "Bash"}, activity.Event{
			Kind: activity.Blocked, Ask: activity.AskApproval, Tool: "Bash"}},
		{"PermissionRequest", map[string]any{"tool_name": "AskUserQuestion"}, activity.Event{
			Kind: activity.Blocked, Ask: activity.AskQuestion, Tool: "AskUserQuestion"}},
		{"Elicitation", nil, activity.Event{Kind: activity.Blocked, Ask: activity.AskQuestion}},
		{"PostToolBatch", nil, activity.Event{Kind: activity.ToolsEnd}},
		{"Interrupt", nil, activity.Event{Kind: activity.Interrupted}},
		{"PreToolUse", map[string]any{"tool_name": "Read", "agent_id": "a1"}, activity.Event{
			Kind: activity.ToolStart, Doing: activity.StatusSearching, Tool: "Read", AgentID: "a1"}},
		{"PostToolUseFailure", bash(false), activity.Event{
			Kind: activity.ToolEnd, Doing: activity.StatusThinking, Tool: "Bash", ToolID: "t1"}},
		{"PermissionDenied", nil, activity.Event{Kind: activity.ToolEnd, Doing: activity.StatusThinking}},
		{"SubagentStart", map[string]any{"agent_id": "a1"}, activity.Event{Kind: activity.AgentStart, AgentID: "a1"}},
		{"SubagentStop", map[string]any{"agent_id": "a1"}, activity.Event{Kind: activity.AgentEnd, AgentID: "a1"}},
		{"PreCompact", nil, activity.Event{Kind: activity.CompactStart}},
		{"PostCompact", nil, activity.Event{Kind: activity.CompactEnd}},
		{"Notification", map[string]any{"notification_type": "permission_prompt"}, activity.Event{Kind: activity.Blocked, Ask: activity.AskApproval}},
		{"Notification", map[string]any{"notification_type": "quota_auto_resume_stale"}, activity.Event{Kind: activity.Blocked, Ask: activity.AskResume}},
		{"Notification", map[string]any{"notification_type": "elicitation_url_dialog"}, activity.Event{Kind: activity.Blocked, Ask: activity.AskLink}},
		{"Notification", map[string]any{"notification_type": "idle_prompt"}, activity.Event{Kind: activity.TurnReminder}},
		{"Notification", map[string]any{"notification_type": "elicitation_complete"}, activity.Event{Kind: activity.Answered, Doing: activity.StatusThinking}},
		{"Notification", map[string]any{"notification_type": "auth_success"}, activity.Event{}},
		{"Stop", nil, activity.Event{Kind: activity.TurnEnd}},
		{"stop", map[string]any{"status": "aborted"}, activity.Event{Kind: activity.Interrupted}},
		{"StopCancelled", nil, activity.Event{Kind: activity.Interrupted}},
		{"StopFailure", nil, activity.Event{Kind: activity.TurnFailed}},
		{"SessionEnd", nil, activity.Event{Kind: activity.SessionEnd}},
	}
	for _, tc := range cases {
		out := ParseHook(ParseInput{Source: "claude", Event: tc.event, SessionID: "s1", Raw: tc.raw})
		var got activity.Event
		if len(out) > 0 && out[0].Event != nil {
			got = *out[0].Event
		}
		if got != tc.want {
			t.Errorf("%s %v:\n got %+v\nwant %+v", tc.event, tc.raw, got, tc.want)
		}
	}
}

func TestStopCountsWhatIsLeft(t *testing.T) {
	out := ParseHook(ParseInput{Source: "claude", Event: "Stop", Raw: map[string]any{
		"background_tasks": []any{
			map[string]any{"type": "subagent"}, map[string]any{"type": "shell"}, map[string]any{"type": "monitor"},
		},
	}})
	got := out[0].Event.Tasks
	if got == nil || *got != (activity.Tasks{Total: 3, Agents: 1, Shells: 1}) {
		t.Fatalf("got %+v", got)
	}
	out = ParseHook(ParseInput{Source: "claude", Event: "Stop"})
	if out[0].Event.Tasks != nil {
		t.Fatal("no list is not the same as nothing running")
	}
}

func TestToolDoing(t *testing.T) {
	for tool, want := range map[string]activity.Status{
		"": activity.StatusThinking, "Task": activity.StatusBackground, "Bash": activity.StatusRunning,
		"Grep": activity.StatusSearching, "Edit": activity.StatusEditing, "TodoWrite": activity.StatusToolUse,
	} {
		if got := ToolDoing(tool); got != want {
			t.Errorf("%q: got %s want %s", tool, got, want)
		}
	}
}
