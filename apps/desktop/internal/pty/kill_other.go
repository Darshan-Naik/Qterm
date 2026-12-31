//go:build windows

package pty

import "os/exec"

func killSessionTree(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = cmd.Process.Kill()
}

func isClosedPTYErrno(error) bool { return false }
