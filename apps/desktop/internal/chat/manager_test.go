package chat

import (
	"sync"
	"testing"
	"time"
)

func TestSendRetryAndPermissionMode(t *testing.T) {
	var mu sync.Mutex
	var delivered []string
	var events []Event
	m := NewManager(func(ev Event) {
		mu.Lock()
		events = append(events, ev)
		mu.Unlock()
	}, func(sessionID, prompt string) error {
		mu.Lock()
		delivered = append(delivered, prompt)
		mu.Unlock()
		return nil
	})

	if err := m.Send("s1", "hello"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	st := m.Snapshot("s1")
	if !st.Working || len(st.Items) < 2 {
		t.Fatalf("after send: %+v", st)
	}
	if st.Items[0].Kind != "user" || st.Items[1].Kind != "thinking" {
		t.Fatalf("items: %+v", st.Items)
	}

	m.MarkInterrupted("s1")
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	if st.Working || !st.CanRetry {
		t.Fatalf("after interrupt: %+v", st)
	}

	if err := m.Retry("s1"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	mu.Lock()
	n := len(delivered)
	mu.Unlock()
	if n != 2 {
		t.Fatalf("delivered %d want 2: %v", n, delivered)
	}

	st = m.SetPermissionMode("s1", "plan")
	if st.PermissionMode != ModePlan {
		t.Fatalf("mode: %q", st.PermissionMode)
	}
	st = m.SetModel("s1", "sonnet")
	if st.Model != "sonnet" {
		t.Fatalf("model: %q", st.Model)
	}
}

func TestObserveAgentToolAndPlan(t *testing.T) {
	m := NewManager(nil, nil)
	m.ObserveAgent("s1", "animate", map[string]any{
		"state":   "running",
		"tool":    "Bash",
		"summary": "ls -la",
		"phase":   "pre",
	})
	time.Sleep(60 * time.Millisecond)
	st := m.Snapshot("s1")
	if !st.Working {
		t.Fatal("expected working")
	}
	foundTool := false
	for _, it := range st.Items {
		if it.Kind == "tool" && it.Name == "Bash" && it.Status == "running" {
			foundTool = true
		}
	}
	if !foundTool {
		t.Fatalf("tool card missing: %+v", st.Items)
	}

	m.ObserveAgent("s1", "animate", map[string]any{
		"state": "tool_use",
		"tool":  "TodoWrite",
		"phase": "pre",
		"planSteps": []map[string]any{
			{"id": "1", "content": "Inspect chat", "status": "in_progress"},
			{"id": "2", "content": "Ship cards", "status": "pending"},
		},
	})
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	foundPlan := false
	for _, it := range st.Items {
		if it.Kind == "plan" && len(it.Steps) == 2 {
			foundPlan = true
		}
	}
	if !foundPlan {
		t.Fatalf("plan card missing: %+v", st.Items)
	}

	m.ObserveAgent("s1", "animate", map[string]any{"state": "action_required", "tool": "Bash", "summary": "rm -rf /"})
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	foundPerm := false
	var permID string
	for _, it := range st.Items {
		if it.Kind == "permission" && it.Status == "pending" {
			foundPerm = true
			permID = it.ID
		}
	}
	if !foundPerm {
		t.Fatalf("permission card missing: %+v", st.Items)
	}
	if err := m.RespondPermission("s1", permID, false); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	for _, it := range st.Items {
		if it.ID == permID && it.Status != "denied" {
			t.Fatalf("permission status: %+v", it)
		}
	}

	m.ObserveAgent("s1", "animate", map[string]any{"state": "task_complete"})
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	if st.Working {
		t.Fatal("expected idle")
	}
}

func TestNormalizePermissionMode(t *testing.T) {
	if NormalizePermissionMode("acceptEdits") != ModeAcceptEdits {
		t.Fatal("acceptEdits")
	}
	if NormalizePermissionMode("bypassPermissions") != ModeFullAccess {
		t.Fatal("bypass")
	}
}
