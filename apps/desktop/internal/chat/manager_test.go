package chat

import (
	"strings"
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
	}, func(sessionID, prompt string, _ Delivery) error {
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
	st = m.SetModel("s1", "sonnet", nil)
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

func TestContextRecoveryRewindAndSideChat(t *testing.T) {
	var delivered []string
	m := NewManager(nil, func(sessionID, prompt string, _ Delivery) error {
		delivered = append(delivered, prompt)
		return nil
	})

	m.SetContext("s1", 40_000, 200_000)
	st := m.Snapshot("s1")
	if st.ContextUsed != 40_000 || st.ContextMax != 200_000 {
		t.Fatalf("context: %+v", st)
	}

	if err := m.Send("s1", "hello"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	m.MarkInterrupted("s1")
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	var recoverID string
	for _, it := range st.Items {
		if it.Kind == "recovery" && it.Status == "pending" {
			recoverID = it.ID
		}
	}
	if recoverID == "" {
		t.Fatalf("recovery missing: %+v", st.Items)
	}

	if err := m.RespondRecovery("s1", recoverID, "rewind"); err != nil {
		t.Fatal(err)
	}
	st = m.Snapshot("s1")
	for _, it := range st.Items {
		if it.Kind == "user" && it.Text == "hello" {
			t.Fatalf("user turn should be rewound: %+v", st.Items)
		}
	}

	if err := m.SideSend("s1", "What does AuthService do?"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	side := m.SideSnapshot("s1")
	if len(side.Items) < 1 || side.Items[0].Kind != "user" {
		t.Fatalf("side items: %+v", side.Items)
	}
	if len(delivered) == 0 || !strings.Contains(delivered[len(delivered)-1], "lookup only") {
		t.Fatalf("framed deliver: %v", delivered)
	}

	form, err := m.ProposeSideChange("s1", "Rename AuthService", "Rename AuthService to SessionAuth")
	if err != nil {
		t.Fatal(err)
	}
	if err := m.RespondForm("s1", form.ID, true); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	st = m.Snapshot("s1")
	foundUser := false
	for _, it := range st.Items {
		if it.Kind == "user" && it.Text == "Rename AuthService to SessionAuth" {
			foundUser = true
		}
	}
	if !foundUser {
		t.Fatalf("approved form did not send: %+v", st.Items)
	}

	id := m.UpsertShellCard("s1", "", "echo hi", "bash", "pending")
	if id == "" {
		t.Fatal("shell id")
	}
	_ = m.UpsertShellCard("s1", id, "echo hi", "bash", "done")
	st = m.Snapshot("s1")
	shellCount := 0
	for _, it := range st.Items {
		if it.Kind == "shell" {
			shellCount++
			if it.Status != "done" {
				t.Fatalf("shell status: %+v", it)
			}
		}
	}
	if shellCount != 1 {
		t.Fatalf("shell cards: %d", shellCount)
	}

	m.UpsertMermaidCard("s1", "", "flowchart TD\n  A-->B")
	st = m.Snapshot("s1")
	foundMermaid := false
	for _, it := range st.Items {
		if it.Kind == "mermaid" {
			foundMermaid = true
		}
	}
	if !foundMermaid {
		t.Fatalf("mermaid missing: %+v", st.Items)
	}
}

func TestChoiceNoticesReplaceUntilNextPrompt(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })

	// Switching models repeatedly without a prompt keeps one notice.
	m.SetModel("s1", "gemini-helium", nil)
	m.SetModel("s1", "gemini-4-carbon", nil)
	m.SetModel("s1", "gemini-4-neon", nil)

	// Switching permission modes repeatedly without a prompt keeps one notice,
	// and switching model again still replaces the earlier model notice.
	m.SetPermissionMode("s1", ModePlan)
	m.SetPermissionMode("s1", ModeAuto)
	m.SetModelNamed("s1", "opus-5.6", "Opus 5.6", []string{"low", "high"})
	m.SetEffort("s1", "high")
	st := m.Snapshot("s1")

	if len(st.Items) != 2 {
		t.Fatalf("expected 2 choice notices, got %d: %+v", len(st.Items), st.Items)
	}
	if st.Items[0].Text != "Model changed to Opus 5.6 high" || st.Items[1].Text != "Permission changed to auto" {
		t.Fatalf("unexpected choice notices: %+v", st.Items)
	}
	firstModelID, firstModeID := st.Items[0].ID, st.Items[1].ID

	// Sending a prompt starts a new turn; later switches add fresh notices,
	// which again replace in place if switched before the next prompt.
	if err := m.Send("s1", "hello"); err != nil {
		t.Fatal(err)
	}
	m.SetModelNamed("s1", "sonnet", "Sonnet", []string{"low", "medium"})
	m.SetModelNamed("s1", "opus", "Opus", []string{"low", "high", "xhigh"})
	m.SetEffort("s1", "xhigh")
	m.SetPermissionMode("s1", ModeAcceptEdits)
	m.SetPermissionMode("s1", ModeFullAccess)
	st = m.Snapshot("s1")

	var modelNotices, modeNotices []Item
	for _, it := range st.Items {
		if strings.HasPrefix(it.ID, modelNoticePrefix) {
			modelNotices = append(modelNotices, it)
		}
		if strings.HasPrefix(it.ID, modeNoticePrefix) {
			modeNotices = append(modeNotices, it)
		}
	}
	if len(modelNotices) != 2 || modelNotices[0].ID != firstModelID || modelNotices[0].Text != "Model changed to Opus 5.6 high" || modelNotices[1].Text != "Model changed to Opus extra high" {
		t.Fatalf("unexpected model notices: %+v", modelNotices)
	}
	if len(modeNotices) != 2 || modeNotices[0].ID != firstModeID || modeNotices[0].Text != "Permission changed to auto" || modeNotices[1].Text != "Permission changed to full access" {
		t.Fatalf("unexpected mode notices: %+v", modeNotices)
	}

	// Changing effort alone after a prompt posts its own concise notice.
	if err := m.Send("s1", "next"); err != nil {
		t.Fatal(err)
	}
	m.SetEffort("s1", "low")
	m.SetEffort("s1", "high")
	st = m.Snapshot("s1")
	last := st.Items[len(st.Items)-1]
	if last.Text != "Effort changed to high" {
		t.Fatalf("expected effort notice, got %+v", last)
	}
}
