package main

import (
	"encoding/base64"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
	"qterm/internal/scrollback"
)

// runEvents is what the chat was told of its runs.
type runEvents struct {
	mu     sync.Mutex
	output map[string]string
	exits  map[string]map[string]any
}

func (e *runEvents) printed(id string) string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.output[id]
}

func (e *runEvents) exit(id string) map[string]any {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.exits[id]
}

func newShellRunApp(t *testing.T) (*App, *runEvents) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("SHELL", "/bin/sh")
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	sb, err := scrollback.NewStore(filepath.Join(store.DataDir(), "scrollback"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { sb.Close() })
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Shell = "/bin/sh"
		cfg.Sessions = []config.SessionMeta{{ID: "c1", ProjectID: "p1", Cwd: t.TempDir()}}
	})
	a := &App{store: store, scrollback: sb}
	a.activity = a.newActivity()
	a.pty = ptymgr.NewManager("/bin/sh", a.onPtyData, a.onPtyExit)
	t.Cleanup(func() {
		a.shuttingDown = true
		a.pty.CloseAll()
	})

	events := &runEvents{output: map[string]string{}, exits: map[string]map[string]any{}}
	set := func(fn func(string, map[string]any)) {
		shellRunEmitMu.Lock()
		shellRunEmit = fn
		shellRunEmitMu.Unlock()
	}
	set(func(name string, payload map[string]any) {
		events.mu.Lock()
		defer events.mu.Unlock()
		id := payload["runId"].(string)
		switch name {
		case "chat:shell-output":
			raw, _ := base64.StdEncoding.DecodeString(payload["data"].(string))
			events.output[id] += string(raw)
		case "chat:shell-exit":
			events.exits[id] = payload
		}
	})
	t.Cleanup(func() { set(nil) })
	return a, events
}

func startRun(t *testing.T, a *App, command string) string {
	t.Helper()
	id, err := a.StartChatShellRun("c1", "", command)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func TestAChatRunHasARealTerminalOutOfSight(t *testing.T) {
	a, events := newShellRunApp(t)
	id := startRun(t, a, `test -t 0 && echo "tty for ${QTERM_SESSION_ID:-nobody}"; echo oops >&2; exit 3`)
	if len(a.ListSessions()) != 0 {
		t.Fatal("it isn't one of the user's terminals")
	}
	waitFor(t, "the run to end", func() bool { return events.exit(id) != nil })
	if out := events.printed(id); !strings.Contains(out, "tty for nobody") || !strings.Contains(out, "oops") {
		t.Fatalf("printed %q", out)
	}
	if got := events.exit(id); got["exitCode"] != 3 || got["stopped"] != false {
		t.Fatalf("exit %+v", got)
	}
	if _, ok := a.sessionMeta(id); ok || a.chatRunsGoing() {
		t.Fatal("nothing should be left of it")
	}
}

func TestOpeningAChatRunShowsThatRunAndAnswersIt(t *testing.T) {
	a, events := newShellRunApp(t)
	id := startRun(t, a, `printf 'Name? '; read name; echo "hi $name"`)
	waitFor(t, "the question", func() bool { return strings.Contains(events.printed(id), "Name?") })
	dto, err := a.ShowChatShellRun(id)
	if err != nil || dto.ID != id || dto.CreatedBy != createdByTerminalPanel || dto.ProjectID != "p1" {
		t.Fatalf("shown %+v %v", dto, err)
	}
	if len(a.ListSessions()) != 1 {
		t.Fatal("opened, it is one of the panel's terminals")
	}
	if err := a.ResizeSession(id, 90, 20); err != nil {
		t.Fatal(err)
	}
	if err := a.WriteSession(id, "Ada\r"); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the run to end", func() bool { return events.exit(id) != nil })
	if !strings.Contains(events.printed(id), "hi Ada") {
		t.Fatalf("the chat follows along: %q", events.printed(id))
	}
	// The terminal goes on as a shell, under what was printed.
	waitFor(t, "a shell", func() bool { _, up := a.pty.Get(id); return up && a.chatRun(id) == nil })
	if sess, _ := a.pty.Get(id); a.pty.SizeOf(sess) != (ptymgr.Size{Cols: 90, Rows: 20}) {
		t.Fatalf("size %+v", a.pty.SizeOf(sess))
	}
	if err := a.WriteSession(id, "echo still-$((40+2))\r"); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the shell's answer", func() bool {
		raw, _ := a.scrollback.Snapshot(id)
		return strings.Contains(string(raw), "still-42") && strings.Contains(string(raw), "Name?")
	})
	if strings.Contains(events.printed(id), "still-42") {
		t.Fatal("what the user does there next isn't the chat's")
	}
	if err := a.ClearChatShellRun(id); err != nil {
		t.Fatal(err)
	}
	if _, up := a.pty.Get(id); !up {
		t.Fatal("clearing the block leaves the user's terminal")
	}
}

func TestAFinishedChatRunCanStillBeOpened(t *testing.T) {
	a, events := newShellRunApp(t)
	id := startRun(t, a, "echo built")
	waitFor(t, "the run to end", func() bool { return events.exit(id) != nil })
	if _, err := a.ShowChatShellRun(id); err != nil {
		t.Fatal(err)
	}
	if raw, _ := a.scrollback.Snapshot(id); !strings.Contains(string(raw), "built") {
		t.Fatalf("its output comes along: %q", raw)
	}
	if _, up := a.pty.Get(id); !up || len(a.ListSessions()) != 1 {
		t.Fatal("with a shell to go on in")
	}
	// Closed by the user: gone, not started again.
	if err := a.KillSession(id); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "it to close", func() bool { _, up := a.pty.Get(id); return !up })
	if _, err := a.ShowChatShellRun(id); err == nil {
		t.Fatal("a closed terminal can't be shown")
	}
}

func TestClosingAChatRunsTerminalStopsIt(t *testing.T) {
	a, events := newShellRunApp(t)
	id := startRun(t, a, "sleep 30")
	if _, err := a.ShowChatShellRun(id); err != nil {
		t.Fatal(err)
	}
	if err := a.KillSession(id); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the run to end", func() bool { return events.exit(id) != nil })
	if events.exit(id)["stopped"] != true {
		t.Fatalf("exit %+v", events.exit(id))
	}
	waitFor(t, "it to be gone", func() bool { _, up := a.pty.Get(id); return !up && a.chatRun(id) == nil })
	if _, ok := a.sessionMeta(id); ok {
		t.Fatal("no shell takes its place")
	}
}

func TestStopAndClearAChatRun(t *testing.T) {
	a, events := newShellRunApp(t)
	stopped, cleared := startRun(t, a, "sleep 30"), startRun(t, a, "sleep 30")
	if !a.chatRunsGoing() {
		t.Fatal("both are under way")
	}
	if err := a.StopChatShellRun(stopped); err != nil {
		t.Fatal(err)
	}
	if err := a.ClearChatShellRun(cleared); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "both to end", func() bool { return events.exit(stopped) != nil && events.exit(cleared) != nil })
	if events.exit(stopped)["stopped"] != true {
		t.Fatalf("exit %+v", events.exit(stopped))
	}
	waitFor(t, "the cleared one to be forgotten", func() bool { return a.chatRun(cleared) == nil })
	if a.chatRun(stopped) == nil {
		t.Fatal("a stopped one can still be opened")
	}
}
