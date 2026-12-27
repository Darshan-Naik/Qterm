package core

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// startRelay runs the hook relay against a bridge that takes delay to answer,
// as an agent would: in a process group of its own, killed once it returns.
func startRelay(t *testing.T, delay time.Duration, body string) (took time.Duration, got <-chan string) {
	t.Helper()
	posts := make(chan string, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		time.Sleep(delay)
		posts <- string(b)
	}))
	t.Cleanup(srv.Close)
	data := t.TempDir()
	if err := os.WriteFile(EndpointPath(data), []byte(fmt.Sprintf(`{"url": %q, "token": "t"}`, srv.URL)), 0o600); err != nil {
		t.Fatal(err)
	}
	script := filepath.Join(data, "relay.sh")
	if err := WritePluginRelay(script, data, "t", "claude"); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("/bin/bash", script, "claude")
	cmd.Env = append(os.Environ(), "QTERM_SESSION_ID=s1")
	cmd.Stdin = strings.NewReader(body)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	start := time.Now()
	// Output waits for every holder of its pipes, the way an agent does.
	out, err := cmd.Output()
	took = time.Since(start)
	if err != nil || strings.TrimSpace(string(out)) != "{}" {
		t.Fatalf("answered %q, %v", out, err)
	}
	_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	return took, posts
}

func TestRelayDoesNotHoldTheAgentUp(t *testing.T) {
	// More than one argument may hold, which a tool's output can be.
	body := `{"hook_event_name":"PostToolUse","tool_response":"` + strings.Repeat("x", 1_500_000) + `"}`
	took, got := startRelay(t, time.Second, body)
	if took > 900*time.Millisecond {
		t.Errorf("the hook took %s, so it waited for the bridge", took)
	}
	select {
	case b := <-got:
		if b != body {
			t.Errorf("%d bytes arrived of %d", len(b), len(body))
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the event never arrived")
	}
}

func TestRelayWaitsForASessionsEnd(t *testing.T) {
	took, got := startRelay(t, 300*time.Millisecond, `{"hook_event_name":"SessionEnd"}`)
	if took < 300*time.Millisecond {
		t.Errorf("returned after %s, before the event was in", took)
	}
	if len(got) != 1 {
		t.Error("not delivered")
	}
}

func TestAsyncHooks(t *testing.T) {
	hooks := NestedCommandHooks([]string{"PreToolUse", "Stop", "SessionEnd"}, "bash", nil, map[string]any{"timeout": 5})
	AsyncHooks(hooks, "SessionEnd", "Stop")
	for event, want := range map[string]any{"PreToolUse": true, "Stop": nil, "SessionEnd": nil} {
		hook := hooks[event].([]any)[0].(map[string]any)["hooks"].([]any)[0].(map[string]any)
		if hook["async"] != want {
			t.Errorf("%s: async = %v", event, hook["async"])
		}
	}
}
