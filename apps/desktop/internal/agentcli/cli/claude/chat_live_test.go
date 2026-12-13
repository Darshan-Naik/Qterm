package claude

import (
	"os"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Runs the real `claude` once: start, stream a reply, finish, resume.
// QTERM_LIVE_CHAT=1 turns it on; QTERM_LIVE_MODEL picks the model (haiku by
// default, to keep it cheap).
func TestLiveChatRoundTrip(t *testing.T) {
	if os.Getenv("QTERM_LIVE_CHAT") != "1" {
		t.Skip("set QTERM_LIVE_CHAT=1 to run against the installed claude")
	}
	model := os.Getenv("QTERM_LIVE_MODEL")
	if model == "" {
		model = "haiku"
	}
	cwd := t.TempDir()
	host := newFakeHost()
	conn, err := chatProvider{}.StartChat(core.ChatStartOptions{
		SessionID: "live-test", Cwd: cwd, PermissionMode: chat.ModeAsk, Model: model,
	}, host)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	defer conn.Close()

	conn.Send("Reply with the single word ok", nil, false)
	reply := waitFor(t, 3*time.Minute, func() (string, bool) {
		host.mu.Lock()
		defer host.mu.Unlock()
		if len(host.working) < 2 || host.working[len(host.working)-1] {
			return "", false
		}
		for _, id := range host.order {
			it := host.items[id]
			if it.Kind == "assistant" && !it.Streaming && strings.TrimSpace(it.Text) != "" {
				return it.Text, true
			}
		}
		for _, id := range host.order {
			if it := host.items[id]; it.Kind == "notice" && it.Tone == "error" {
				t.Fatalf("turn failed: %s", it.Text)
			}
		}
		return "", false
	})
	if !strings.Contains(strings.ToLower(reply), "ok") {
		t.Fatalf("reply = %q", reply)
	}
	host.mu.Lock()
	resumeIDs := append([]string(nil), host.resumeIDs...)
	host.mu.Unlock()
	if len(resumeIDs) == 0 || resumeIDs[0] == "" {
		t.Fatal("resume id never set")
	}
	waitFor(t, 30*time.Second, func() (string, bool) {
		host.mu.Lock()
		defer host.mu.Unlock()
		return "", host.ctxMax > 0
	})
	models, err := conn.ListModels()
	if err != nil || len(models) == 0 {
		t.Fatalf("models: %v %v", models, err)
	}
	t.Logf("reply %q, session %s, %d models", reply, resumeIDs[0], len(models))
	conn.Close()

	// The transcript reads back as the same conversation.
	var items []chat.Item
	waitFor(t, 10*time.Second, func() (string, bool) {
		items, _ = chatProvider{}.LoadChatHistory(cwd, resumeIDs[0])
		return "", len(items) >= 2
	})
	if items[0].Kind != "user" || !strings.Contains(items[0].Text, "single word ok") {
		t.Fatalf("history = %+v", items)
	}
}

func waitFor(t *testing.T, limit time.Duration, check func() (string, bool)) string {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		if v, ok := check(); ok {
			return v
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("timed out")
	return ""
}
