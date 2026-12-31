//go:build !windows

package pty

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

func TestCloseAllKillsChildProcesses(t *testing.T) {
	dir := t.TempDir()
	pidFile := filepath.Join(dir, "child.pid")

	m := NewManager("/bin/sh", nil, nil)
	sess, err := m.Create(CreateOpts{Cwd: dir})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer m.CloseAll()

	// Spawn a background child process inside the PTY and record its PID.
	cmd := "sleep 60 & echo $! > " + pidFile + "\n"
	if err := m.Write(sess.ID, []byte(cmd)); err != nil {
		t.Fatalf("Write: %v", err)
	}

	var childPID int
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		raw, err := os.ReadFile(pidFile)
		if err == nil {
			if n, err := strconv.Atoi(strings.TrimSpace(string(raw))); err == nil && n > 0 {
				childPID = n
				break
			}
		}
		time.Sleep(25 * time.Millisecond)
	}
	if childPID <= 0 {
		t.Fatalf("background child did not start in time")
	}

	if err := syscall.Kill(childPID, 0); err != nil {
		t.Fatalf("expected child %d to be alive before CloseAll: %v", childPID, err)
	}

	m.CloseAll()

	// Verify the child process is terminated (no orphan left behind).
	deadDeadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadDeadline) {
		if err := syscall.Kill(childPID, 0); err != nil {
			return
		}
		time.Sleep(25 * time.Millisecond)
	}
	_ = syscall.Kill(childPID, syscall.SIGKILL)
	t.Fatalf("child process %d survived CloseAll()", childPID)
}

func TestLastOutputArrivesBeforeTheExit(t *testing.T) {
	var mu sync.Mutex
	var out strings.Builder
	atExit := make(chan string, 1)
	m := NewManager("/bin/sh", func(_ string, data []byte) {
		mu.Lock()
		defer mu.Unlock()
		out.Write(data)
	}, func(_ string, code int) {
		mu.Lock()
		defer mu.Unlock()
		atExit <- strconv.Itoa(code) + ":" + out.String()
	})
	sess, err := m.Create(CreateOpts{Cwd: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	// Enough output that some is still in the terminal when the shell ends.
	if err := m.Write(sess.ID, []byte("i=0; while [ $i -lt 3000 ]; do echo line $i; i=$((i+1)); done; echo the-very-end; exit 7\n")); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-atExit:
		if !strings.HasPrefix(got, "7:") || !strings.Contains(got, "\nthe-very-end\r") {
			t.Fatalf("exit saw %q", got[max(0, len(got)-200):])
		}
	case <-time.After(20 * time.Second):
		t.Fatal("no exit")
	}
	select {
	case <-sess.Done():
	case <-time.After(time.Second):
		t.Fatal("Done not closed after the exit handler")
	}
}

func TestResizeClosedOrMissingSessionIsNoop(t *testing.T) {
	m := NewManager("/bin/sh", nil, nil)
	defer m.CloseAll()

	// Unknown session id is a clean no-op.
	if err := m.Resize("does-not-exist", 100, 30); err != nil {
		t.Fatalf("Resize unknown session: %v", err)
	}

	// Killed session: resizing both immediately after Kill and after Done must not error.
	killed, err := m.Create(CreateOpts{Cwd: t.TempDir()})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := m.Resize(killed.ID, 120, 40); err != nil {
		t.Fatalf("Resize live session: %v", err)
	}
	if err := m.Kill(killed.ID); err != nil {
		t.Fatalf("Kill: %v", err)
	}
	if err := m.Resize(killed.ID, 100, 30); err != nil {
		t.Fatalf("Resize right after Kill: %v", err)
	}
	select {
	case <-killed.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("killed session did not finish")
	}
	if err := m.Resize(killed.ID, 90, 25); err != nil {
		t.Fatalf("Resize after Done: %v", err)
	}

	// Self-exited session: resizing after exit must not error.
	exited, err := m.Create(CreateOpts{Cwd: t.TempDir(), Argv: []string{"/bin/sh", "-c", "exit 0"}})
	if err != nil {
		t.Fatalf("Create exited: %v", err)
	}
	select {
	case <-exited.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("exited session did not finish")
	}
	if err := m.Resize(exited.ID, 80, 24); err != nil {
		t.Fatalf("Resize after self-exit: %v", err)
	}
}

func TestWriteClosedOrMissingSessionIsNoop(t *testing.T) {
	m := NewManager("/bin/sh", nil, nil)
	defer m.CloseAll()

	// Unknown session id is a clean no-op for both Write and WriteInput.
	if err := m.Write("does-not-exist", []byte("\x1b")); err != nil {
		t.Fatalf("Write unknown session: %v", err)
	}
	if err := m.WriteInput("does-not-exist", []byte("\x1b")); err != nil {
		t.Fatalf("WriteInput unknown session: %v", err)
	}

	// Killed session: writing immediately after Kill and after Done must not error.
	killed, err := m.Create(CreateOpts{Cwd: t.TempDir()})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := m.Kill(killed.ID); err != nil {
		t.Fatalf("Kill: %v", err)
	}
	if err := m.Write(killed.ID, []byte("\x1b")); err != nil {
		t.Fatalf("Write right after Kill: %v", err)
	}
	if err := m.WriteInput(killed.ID, []byte("\x1b")); err != nil {
		t.Fatalf("WriteInput right after Kill: %v", err)
	}
	select {
	case <-killed.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("killed session did not finish")
	}
	if err := m.Write(killed.ID, []byte("x")); err != nil {
		t.Fatalf("Write after Done: %v", err)
	}
	if err := m.WriteInput(killed.ID, []byte("x")); err != nil {
		t.Fatalf("WriteInput after Done: %v", err)
	}

	// Self-exited session: writing after exit must not error.
	exited, err := m.Create(CreateOpts{Cwd: t.TempDir(), Argv: []string{"/bin/sh", "-c", "exit 0"}})
	if err != nil {
		t.Fatalf("Create exited: %v", err)
	}
	select {
	case <-exited.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("exited session did not finish")
	}
	if err := m.Write(exited.ID, []byte("\x1b")); err != nil {
		t.Fatalf("Write after self-exit: %v", err)
	}
	if err := m.WriteInput(exited.ID, []byte("\x1b")); err != nil {
		t.Fatalf("WriteInput after self-exit: %v", err)
	}
}
