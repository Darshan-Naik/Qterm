package claude

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

func TestInitPayloadIncludesBlockedHooksWhenAskWhenBlocked(t *testing.T) {
	without := initPayload(core.ChatStartOptions{}, nil)
	if _, ok := without["hooks"]; ok {
		t.Fatalf("did not expect hooks when AskWhenBlocked is false: %+v", without)
	}

	with := initPayload(core.ChatStartOptions{AskWhenBlocked: true}, nil)
	hooks, ok := with["hooks"].(map[string]any)
	if !ok {
		t.Fatalf("expected hooks map, got %T", with["hooks"])
	}
	if _, ok := hooks["PermissionDenied"]; !ok {
		t.Fatalf("missing PermissionDenied hook: %+v", hooks)
	}
	if _, ok := hooks["PreToolUse"]; !ok {
		t.Fatalf("missing PreToolUse hook: %+v", hooks)
	}
}

func waitWritten(t *testing.T, h *harness, wantCount int) []jsonObj {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		h.mu.Lock()
		n := len(h.written)
		if n >= wantCount {
			out := append([]jsonObj(nil), h.written...)
			h.mu.Unlock()
			return out
		}
		h.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	t.Fatalf("timed out waiting for %d written messages; got %d", wantCount, len(h.written))
	return nil
}

func TestAskWhenBlockedAllowGrantsOneRetry(t *testing.T) {
	h := newHarness(t)
	h.c.opts.AskWhenBlocked = true
	h.host.approve = func(req core.ChatApproval, _ <-chan struct{}) (core.ChatApprovalResponse, error) {
		if req.CanAlwaysAllow {
			t.Errorf("expected CanAlwaysAllow=false for classifier block")
		}
		if req.ToolName != "Bash" {
			t.Errorf("ToolName = %q, want Bash", req.ToolName)
		}
		if !strings.Contains(req.Reason, "risky command") {
			t.Errorf("Reason = %q, want mention of risky command", req.Reason)
		}
		return core.ChatApprovalResponse{Decision: "allow"}, nil
	}

	// 1. PermissionDenied hook arrives; user allows -> retry: true.
	deniedReq, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": "req-deny-1",
		"request": jsonObj{
			"subtype":     "hook_callback",
			"callback_id": hookBlockedDenied,
			"tool_use_id": "tu-1",
			"input": jsonObj{
				"hook_event_name": "PermissionDenied",
				"tool_name":       "Bash",
				"tool_use_id":     "tu-1",
				"tool_input":      jsonObj{"command": "rm -rf build", "timeout": 30},
				"reason":          "risky command",
			},
		},
	})
	h.c.handleLine(deniedReq)

	written := waitWritten(t, h, 1)
	resp1 := rec(rec(written[0]["response"])["response"])
	hso1 := rec(resp1["hookSpecificOutput"])
	if str(hso1["hookEventName"]) != "PermissionDenied" || !isTrue(hso1["retry"]) {
		t.Fatalf("expected PermissionDenied retry=true, got %+v", written[0])
	}

	// 2. PreToolUse for the exact same call (canonical JSON key order) is allowed once.
	preReq1, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": "req-pre-1",
		"request": jsonObj{
			"subtype":     "hook_callback",
			"callback_id": hookBlockedAllow,
			"input": jsonObj{
				"hook_event_name": "PreToolUse",
				"tool_name":       "Bash",
				"tool_input":      jsonObj{"timeout": 30, "command": "rm -rf build"},
			},
		},
	})
	h.c.handleLine(preReq1)

	written = waitWritten(t, h, 2)
	resp2 := rec(rec(written[1]["response"])["response"])
	hso2 := rec(resp2["hookSpecificOutput"])
	if str(hso2["hookEventName"]) != "PreToolUse" || str(hso2["permissionDecision"]) != "allow" {
		t.Fatalf("expected PreToolUse allow, got %+v", written[1])
	}

	// 3. A second PreToolUse for the same call has no remaining grant -> empty {}.
	preReq2, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": "req-pre-2",
		"request": jsonObj{
			"subtype":     "hook_callback",
			"callback_id": hookBlockedAllow,
			"input": jsonObj{
				"hook_event_name": "PreToolUse",
				"tool_name":       "Bash",
				"tool_input":      jsonObj{"command": "rm -rf build", "timeout": 30},
			},
		},
	})
	h.c.handleLine(preReq2)

	written = waitWritten(t, h, 3)
	resp3 := rec(rec(written[2]["response"])["response"])
	if len(resp3) != 0 {
		t.Fatalf("expected empty response after one-time grant consumed, got %+v", resp3)
	}
}

func TestAskWhenBlockedDenyDoesNotGrantRetry(t *testing.T) {
	h := newHarness(t)
	h.c.opts.AskWhenBlocked = true
	h.host.approve = func(_ core.ChatApproval, _ <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "deny"}, nil
	}

	deniedReq, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": "req-deny-2",
		"request": jsonObj{
			"subtype":     "hook_callback",
			"callback_id": hookBlockedDenied,
			"input": jsonObj{
				"hook_event_name": "PermissionDenied",
				"tool_name":       "Bash",
				"tool_input":      jsonObj{"command": "curl example.com"},
				"reason":          "network access",
			},
		},
	})
	h.c.handleLine(deniedReq)

	written := waitWritten(t, h, 1)
	resp1 := rec(rec(written[0]["response"])["response"])
	if len(resp1) != 0 {
		t.Fatalf("expected empty response on user deny, got %+v", resp1)
	}

	preReq, _ := json.Marshal(jsonObj{
		"type":       "control_request",
		"request_id": "req-pre-deny",
		"request": jsonObj{
			"subtype":     "hook_callback",
			"callback_id": hookBlockedAllow,
			"input": jsonObj{
				"hook_event_name": "PreToolUse",
				"tool_name":       "Bash",
				"tool_input":      jsonObj{"command": "curl example.com"},
			},
		},
	})
	h.c.handleLine(preReq)

	written = waitWritten(t, h, 2)
	resp2 := rec(rec(written[1]["response"])["response"])
	if len(resp2) != 0 {
		t.Fatalf("expected no PreToolUse allow after deny, got %+v", resp2)
	}
}

func TestPermissionDeniedNoticeDowngradeForClassifier(t *testing.T) {
	// With AskWhenBlocked=true and classifier reason -> info "Held for your answer: ..."
	h1 := newHarness(t)
	h1.c.opts.AskWhenBlocked = true
	lineClassifier, _ := json.Marshal(jsonObj{
		"type":                 "system",
		"subtype":              "permission_denied",
		"uuid":                 "u1",
		"tool_name":            "Bash",
		"decision_reason_type": "classifier",
		"decision_reason":      "Modifies files outside workspace.",
	})
	h1.c.handleLine(lineClassifier)
	it1 := h1.host.item(t, "denied:u1")
	if it1.Tone != "info" || !strings.HasPrefix(it1.Text, "Held for your answer: Bash.") {
		t.Fatalf("unexpected classifier notice with AskWhenBlocked: %+v", it1)
	}

	// Non-classifier reason stays error "Not allowed: ..."
	lineOther, _ := json.Marshal(jsonObj{
		"type":                 "system",
		"subtype":              "permission_denied",
		"uuid":                 "u2",
		"tool_name":            "Bash",
		"decision_reason_type": "rule",
		"decision_reason":      "Denied by policy.",
	})
	h1.c.handleLine(lineOther)
	it2 := h1.host.item(t, "denied:u2")
	if it2.Tone != "error" || !strings.HasPrefix(it2.Text, "Not allowed: Bash.") {
		t.Fatalf("unexpected non-classifier notice: %+v", it2)
	}

	// With AskWhenBlocked=false, classifier denial stays error.
	h2 := newHarness(t)
	h2.c.handleLine(lineClassifier)
	it3 := h2.host.item(t, "denied:u1")
	if it3.Tone != "error" || !strings.HasPrefix(it3.Text, "Not allowed: Bash.") {
		t.Fatalf("unexpected notice when AskWhenBlocked=false: %+v", it3)
	}
}
