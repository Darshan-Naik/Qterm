package core

import "testing"

func TestParseHookRequestUserInputEvent(t *testing.T) {
	for _, event := range []string{"request_user_input", "RequestUserInput", "UserInputRequest"} {
		out := ParseHook(ParseInput{Source: "codex", Event: event, SessionID: "s1"})
		if len(out) != 1 || payloadState(out[0]) != "action_required" {
			t.Fatalf("event %q: got %#v", event, out)
		}
	}
}

func TestParseHookPreToolUseRequestUserInput(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "codex",
		Event:     "PreToolUse",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "request_user_input"},
	})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}

	other := ParseHook(ParseInput{
		Source:    "codex",
		Event:     "PreToolUse",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "Bash"},
	})
	if len(other) != 1 || payloadState(other[0]) != "running" {
		t.Fatalf("bash pre_tool: %#v", other)
	}
}

func TestParseHookToolActivities(t *testing.T) {
	cases := []struct {
		event string
		raw   map[string]any
		want  string
	}{
		{"PreToolUse", map[string]any{"tool_name": "Grep"}, "searching"},
		{"PreToolUse", map[string]any{"tool_name": "Read"}, "searching"},
		{"PreToolUse", map[string]any{"tool_name": "search_replace"}, "editing"},
		{"PreToolUse", map[string]any{"tool_name": "ApplyPatch"}, "editing"},
		{"PreToolUse", map[string]any{"tool_name": "WebFetch"}, "searching"},
		{"PreToolUse", map[string]any{"tool_name": "CallMcpTool"}, "connecting"},
		{"PreToolUse", map[string]any{"tool_name": "TodoWrite"}, "tool_use"},
		{"beforeShellExecution", map[string]any{"command": "ls"}, "running"},
		{"PreToolUse", map[string]any{"tool_name": "Bash", "tool_input": map[string]any{"run_in_background": true}}, "background"},
		{"PreToolUse", map[string]any{"tool_name": "Task", "tool_input": map[string]any{"subagent_type": "explore"}}, "background"},
		{"PostToolUse", map[string]any{"tool_name": "Bash", "tool_input": map[string]any{"run_in_background": true}}, "background"},
		{"PostToolUse", map[string]any{"tool_name": "Grep"}, "thinking"},
		{"PostToolUseFailure", map[string]any{"tool_name": "Bash"}, "thinking"},
		{"beforeMCPExecution", nil, "connecting"},
		{"afterFileEdit", map[string]any{"file_path": "main.go"}, "editing"},
	}
	for _, tc := range cases {
		out := ParseHook(ParseInput{Source: "claude", Event: tc.event, SessionID: "s1", Raw: tc.raw})
		if len(out) != 1 || payloadState(out[0]) != tc.want {
			t.Fatalf("%s %#v: got %#v want %s", tc.event, tc.raw, out, tc.want)
		}
	}
}

func TestParseHookEnrichesToolPayload(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "PreToolUse",
		SessionID: "s1",
		Raw: map[string]any{
			"tool_name": "Bash",
			"tool_input": map[string]any{
				"command": "go test ./...",
			},
		},
	})
	if len(out) != 1 {
		t.Fatalf("got %#v", out)
	}
	if out[0].Payload["tool"] != "Bash" {
		t.Fatalf("tool: %#v", out[0].Payload)
	}
	if out[0].Payload["summary"] != "go test ./..." {
		t.Fatalf("summary: %#v", out[0].Payload)
	}
	if out[0].Payload["phase"] != "pre" {
		t.Fatalf("phase: %#v", out[0].Payload)
	}

	plan := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "PreToolUse",
		SessionID: "s1",
		Raw: map[string]any{
			"tool_name": "TodoWrite",
			"tool_input": map[string]any{
				"todos": []any{
					map[string]any{"id": "a", "content": "Draft cards", "status": "pending"},
				},
			},
		},
	})
	steps, _ := plan[0].Payload["planSteps"].([]map[string]any)
	if len(steps) != 1 || steps[0]["content"] != "Draft cards" {
		t.Fatalf("planSteps: %#v", plan[0].Payload)
	}
}

func TestParseHookPostToolUseRequestUserInputStaysThinking(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "codex",
		Event:     "PostToolUse",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "request_user_input"},
	})
	if len(out) != 1 || payloadState(out[0]) != "thinking" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookAskUserQuestionClaude(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "PreToolUse",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "AskUserQuestion"},
	})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookAskQuestionCursor(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "cursor",
		Event:     "preToolUse",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "AskQuestion"},
	})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookGeminiToolPermissionNotification(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "gemini",
		Event:     "Notification",
		SessionID: "s1",
		Raw:       map[string]any{"notification_type": "ToolPermission"},
	})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookClaudeElicitationAndPermission(t *testing.T) {
	for _, event := range []string{"Elicitation", "PermissionRequest"} {
		out := ParseHook(ParseInput{Source: "claude", Event: event, SessionID: "s1"})
		if len(out) != 1 || payloadState(out[0]) != "action_required" {
			t.Fatalf("event %q: got %#v", event, out)
		}
	}
}

func TestParseHookGeminiBeforeToolAskUser(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "gemini",
		Event:     "BeforeTool",
		SessionID: "s1",
		Raw:       map[string]any{"tool_name": "ask_user_question"},
	})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookSessionStartIsIdle(t *testing.T) {
	out := ParseHook(ParseInput{Source: "codex", Event: "SessionStart", SessionID: "s1"})
	if len(out) != 1 || payloadState(out[0]) != "idle" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookIdlePromptIsNotNeedsInput(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "Notification",
		SessionID: "s1",
		Raw:       map[string]any{"notification_type": "idle_prompt"},
	})
	if len(out) != 1 || payloadState(out[0]) != "idle" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookStopFailureIsCompleteNotNeedsInput(t *testing.T) {
	out := ParseHook(ParseInput{Source: "claude", Event: "StopFailure", SessionID: "s1"})
	if len(out) != 1 || payloadState(out[0]) != "task_complete" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookGrokStopCancelledIsComplete(t *testing.T) {
	out := ParseHook(ParseInput{Source: "grok", Event: "StopCancelled", SessionID: "s1"})
	if len(out) != 1 || payloadState(out[0]) != "task_complete" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookGrokPermissionDenied(t *testing.T) {
	out := ParseHook(ParseInput{Source: "grok", Event: "PermissionDenied", SessionID: "s1"})
	if len(out) != 1 || payloadState(out[0]) != "action_required" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookUnknownNotificationSilent(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "Notification",
		SessionID: "s1",
		Raw:       map[string]any{"notification_type": "session_init"},
	})
	if len(out) != 0 {
		t.Fatalf("got %#v", out)
	}
}

func payloadState(in Intent) string {
	s, _ := in.Payload["state"].(string)
	return s
}

func payloadName(in Intent) string {
	s, _ := in.Payload["name"].(string)
	return s
}

func TestParseHookClaudeRenameSlash(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "UserPromptSubmit",
		SessionID: "s1",
		Raw:       map[string]any{"prompt": "/rename Fix login redirect"},
	})
	var renamed, source string
	for _, in := range out {
		if in.Type == IntentRename {
			renamed = payloadName(in)
			source, _ = in.Payload["source"].(string)
		}
	}
	if renamed != "Fix login redirect" || source != "rename_slash" {
		t.Fatalf("rename want Fix login redirect/rename_slash got %#v", out)
	}
}

func TestParseHookClaudeRenameQuoted(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "UserPromptSubmit",
		SessionID: "s1",
		Raw:       map[string]any{"prompt": `/rename "auth"`},
	})
	var renamed string
	for _, in := range out {
		if in.Type == IntentRename {
			renamed = payloadName(in)
		}
	}
	if renamed != "auth" {
		t.Fatalf("got %#v", out)
	}
}

func TestParseHookRenameSlashWinsOverStaleCustomTitle(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "UserPromptSubmit",
		SessionID: "s1",
		Raw: map[string]any{
			"prompt":       "/rename Auth flow",
			"customTitle":  "Quasar",
			"sessionTitle": "Quasar",
		},
	})
	var renamed, source string
	for _, in := range out {
		if in.Type == IntentRename {
			renamed = payloadName(in)
			source, _ = in.Payload["source"].(string)
		}
	}
	if renamed != "Auth flow" || source != "rename_slash" {
		t.Fatalf("slash rename should win over stale customTitle, got %#v", out)
	}
}

func TestParseHookBareRenameWaitsForTranscript(t *testing.T) {
	out := ParseHook(ParseInput{
		Source:    "claude",
		Event:     "UserPromptSubmit",
		SessionID: "s1",
		Raw: map[string]any{
			"prompt":          "/rename",
			"transcript_path": "/tmp/session.jsonl",
			"customTitle":     "Quasar",
		},
	})
	var source, path, name string
	for _, in := range out {
		if in.Type == IntentRename {
			source, _ = in.Payload["source"].(string)
			path, _ = in.Payload["transcriptPath"].(string)
			name = payloadName(in)
		}
	}
	if source != "rename_slash_auto" || path != "/tmp/session.jsonl" {
		t.Fatalf("bare /rename should arm transcript wait, got %#v", out)
	}
	if name != "" {
		t.Fatalf("bare /rename must not use stale customTitle %q", name)
	}
	if !IsBareRenameSlash("/rename") || !IsBareRenameSlash("  /title  ") {
		t.Fatal("expected bare rename/title")
	}
}

func TestTitleFromRenameSlashIgnoresBareAndOtherCommands(t *testing.T) {
	if TitleFromRenameSlash("/rename") != "" {
		t.Fatal("bare /rename should not rename")
	}
	if TitleFromRenameSlash("/compact") != "" {
		t.Fatal("other slash commands should not rename")
	}
	if TitleFromRenameSlash("rename this tab") != "" {
		t.Fatal("plain text should not parse as slash rename")
	}
}
