package claude

import (
	"encoding/json"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func beforeTool(t *testing.T, h *harness, id string, input jsonObj) jsonObj {
	t.Helper()
	input["hook_event_name"] = "PreToolUse"
	line, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": id,
		"request":    jsonObj{"subtype": "hook_callback", "callback_id": hookBeforeTool, "input": input},
	})
	h.mu.Lock()
	n := len(h.written)
	h.mu.Unlock()
	h.c.handleLine(line)
	written := waitWritten(t, h, n+1)
	return rec(rec(rec(written[n]["response"])["response"])["hookSpecificOutput"])
}

func TestStepGateRefusesOnlyTheAgentsOwnSteps(t *testing.T) {
	h := newHarness(t)
	var asked []string
	h.c.opts.StepGate = func(tool string) string {
		asked = append(asked, tool)
		if tool == "Bash" {
			return "Hand it over."
		}
		return ""
	}
	out := beforeTool(t, h, "r1", jsonObj{"tool_name": "Bash", "tool_input": jsonObj{"command": "ls"}})
	if str(out["permissionDecision"]) != "deny" || str(out["permissionDecisionReason"]) != "Hand it over." {
		t.Fatalf("got %+v", out)
	}
	if out := beforeTool(t, h, "r2", jsonObj{"tool_name": "Read"}); len(out) != 0 {
		t.Fatalf("an allowed step has nothing said about it: %+v", out)
	}
	// A sub-agent's step and a question to the user never reach the gate.
	beforeTool(t, h, "r3", jsonObj{"tool_name": "Bash", "agent_id": "a1"})
	beforeTool(t, h, "r4", jsonObj{"tool_name": questionTool})
	if got := strings.Join(asked, ","); got != "Bash,Read" {
		t.Fatalf("gate asked about %s", got)
	}
}

func TestStepGateAloneRegistersOnlyBeforeTool(t *testing.T) {
	hooks := chatHooks(core.ChatStartOptions{StepGate: func(string) string { return "" }})
	if _, ok := hooks["PreToolUse"]; !ok || len(hooks) != 1 {
		t.Fatalf("hooks %+v", hooks)
	}
}

func TestDisallowedTools(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{ReadOnly: true, DisallowedTools: core.HelperTools}, false, false), " ")
	if !strings.Contains(args, "--disallowedTools=Agent,Task,Workflow,Edit,Write,NotebookEdit") {
		t.Fatalf("args %s", args)
	}
	if len(core.HelperTools) != 3 {
		t.Fatal("the shared list must not grow")
	}
}

func TestAppOwnCardsAreNeverAsked(t *testing.T) {
	h := newHarness(t)
	h.host.approve = func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
		t.Error("the user was asked")
		return core.ChatApprovalResponse{}, nil
	}
	line, _ := json.Marshal(jsonObj{
		"type": "control_request", "request_id": "p1",
		"request": jsonObj{"subtype": "can_use_tool", "tool_name": "mcp__qterm__bot_express", "tool_use_id": "t1", "input": jsonObj{"mood": "happy"}},
	})
	h.c.handleLine(line)
	res := rec(rec(waitWritten(t, h, 1)[0]["response"])["response"])
	if str(res["behavior"]) != "allow" {
		t.Fatalf("got %+v", res)
	}
	if core.NeverAsks("mcp__other__wrap_up") || core.NeverAsks("wrap_up") {
		t.Fatal("only the app's own tools go unasked")
	}
}
