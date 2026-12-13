//go:build !windows

package pty

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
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
