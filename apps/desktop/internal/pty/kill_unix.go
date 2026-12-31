//go:build !windows

package pty

import (
	"errors"
	"os/exec"
	"syscall"

	"qterm/internal/procs"
)

// killSessionTree terminates the PTY session leader, its entire process group,
// and any descendant processes that may have detached into another group so
// quitting never leaves orphan child processes behind.
func killSessionTree(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	pid := cmd.Process.Pid
	if pid <= 0 {
		return
	}
	if all, err := procs.List(); err == nil {
		desc := procs.Descendants(pid, all)
		// Signal deepest descendants first so children don't reparent before death.
		for i := len(desc) - 1; i >= 0; i-- {
			if desc[i].PID > 0 {
				_ = syscall.Kill(desc[i].PID, syscall.SIGKILL)
			}
		}
	}
	// pty.Start runs the shell as session & process-group leader (Setsid: true),
	// so -pid reaches every process still in the terminal's process group.
	_ = syscall.Kill(-pid, syscall.SIGKILL)
	_ = syscall.Kill(pid, syscall.SIGKILL)
}

func isClosedPTYErrno(err error) bool {
	return errors.Is(err, syscall.EBADF) ||
		errors.Is(err, syscall.EIO) ||
		errors.Is(err, syscall.ENOTTY) ||
		errors.Is(err, syscall.ENXIO) ||
		errors.Is(err, syscall.EPIPE)
}
