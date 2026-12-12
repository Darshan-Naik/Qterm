package codex

import (
	"os"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// TestLiveChat talks to the installed codex. Run with QTERM_LIVE_CHAT=1.
func TestLiveChat(t *testing.T) {
	if os.Getenv("QTERM_LIVE_CHAT") != "1" {
		t.Skip("set QTERM_LIVE_CHAT=1 to run against the installed codex")
	}
	if _, ok := resolveBin(); !ok {
		t.Skip("codex is not installed")
	}
	dir := t.TempDir()
	host := newFakeHost()
	conn, err := provider{}.StartChat(core.ChatStartOptions{
		SessionID: "live-test", Cwd: dir, PermissionMode: chat.ModeAsk,
	}, host)
	if err != nil {
		t.Fatalf("start: %v (notices: %+v)", err, host.notices())
	}
	defer conn.Close()
	if host.resumeID == "" {
		t.Fatal("no thread id")
	}
	if models, err := conn.ListModels(); err != nil || len(models) == 0 {
		t.Fatalf("models: %v %v", models, err)
	}

	conn.Send("Reply with the single word ok", nil, false)
	deadline := time.Now().Add(3 * time.Minute)
	sawWorking := false
	for time.Now().Before(deadline) {
		w := host.lastWorking()
		sawWorking = sawWorking || w
		if sawWorking && !w {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if n := host.notices(); len(n) > 0 {
		t.Fatalf("notices: %+v", n)
	}
	reply := ""
	host.mu.Lock()
	for _, id := range host.order {
		if it := host.items[id]; it.Kind == "assistant" {
			reply = it.Text
		}
	}
	used, max := host.used, host.max
	host.mu.Unlock()
	if !strings.Contains(strings.ToLower(reply), "ok") {
		t.Fatalf("reply %q", reply)
	}
	if used == 0 || max == 0 {
		t.Errorf("no context usage (%d/%d)", used, max)
	}

	items, err := provider{}.LoadChatHistory(dir, host.resumeID)
	if err != nil || len(items) < 2 || items[0].Kind != "user" {
		t.Fatalf("history: %+v %v", items, err)
	}
}
