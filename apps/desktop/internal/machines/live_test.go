package machines

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
)

// TestLive goes through a machine's life on a real one, over real ssh. It runs
// when QTERM_TEST_MACHINE is an address whose ~/.qterm may be written over,
// with QTERM_SSH the ssh to use and QTERM_HOST_DIR where the hosts are.
func TestLive(t *testing.T) {
	address := os.Getenv("QTERM_TEST_MACHINE")
	if address == "" {
		t.Skip("no machine to test on")
	}
	m := New(Options{
		SSH: os.Getenv("QTERM_SSH"), Hosts: &Hosts{Dir: os.Getenv("QTERM_HOST_DIR")}, DataDir: t.TempDir(),
		Event: func(string, json.RawMessage) {}, Changed: func() {},
	})
	t.Cleanup(m.Stop)
	// A Mac with the app on it would answer with that: this is about the host.
	m.shell.apps = nil
	ctx := t.Context()
	if err := m.shell.uninstall(ctx, address); err != nil {
		t.Fatal("clearing:", err)
	}
	until := func(what string, ok func(State) bool) {
		t.Helper()
		began := time.Now()
		for time.Since(began) < 60*time.Second {
			if s := m.States()[0]; ok(s) {
				t.Logf("%s after %s: %+v", what, time.Since(began).Round(10*time.Millisecond), s)
				return
			} else if s.Status == StatusRefused {
				t.Fatalf("%s: refused: %s", what, s.Problem)
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatalf("%s: never; %+v", what, m.States()[0])
	}
	connected := func(s State) bool { return s.Status == Connected }

	m.Add(config.MachineMeta{ID: "box", Name: "Box", Address: address})
	until("installed and connected", connected)

	raw, err := m.Ask(ctx, "box", "CreateSession", "home@box", "t", "")
	if err != nil {
		t.Fatal(err)
	}
	var s struct{ ID, ProjectID, Cwd string }
	_ = json.Unmarshal(raw, &s)
	if s.ProjectID != "home@box" || !strings.HasPrefix(s.Cwd, "/@box/") || m.Owner(s.ID) != "box" {
		t.Errorf("session = %s", raw)
	}

	// The link dies under it. The session doesn't.
	mc := m.find("box")
	client, _ := mc.connected()
	client.Close()
	until("noticed", func(s State) bool { return s.Status != Connected })
	until("back by itself", connected)
	if raw, err := m.Ask(ctx, "box", "ListSessions"); err != nil || !strings.Contains(string(raw), s.ID) {
		t.Errorf("after reconnecting: %s, %v", raw, err)
	}

	if err := m.Update(ctx, "box"); err != nil {
		t.Fatal("update:", err)
	}
	until("back after an update", connected)
	if raw, err := m.Ask(ctx, "box", "ListSessions"); err != nil || !strings.Contains(string(raw), s.ID) {
		t.Errorf("after an update: %s, %v", raw, err)
	}
	if err := m.Remove(ctx, "box", true); err != nil {
		t.Fatal("remove:", err)
	}
	out, err := m.shell.run(ctx, address, `ls "$HOME/.qterm" 2>/dev/null; pgrep -f "$HOME/.qterm/[q]term-host serve" || echo none`, nil)
	if err != nil || !strings.HasSuffix(strings.TrimSpace(out), "none") {
		t.Errorf("left behind: %q, %v", out, err)
	}
}
