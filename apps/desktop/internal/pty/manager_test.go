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
