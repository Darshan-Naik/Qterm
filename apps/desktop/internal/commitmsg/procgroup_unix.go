//go:build !windows

package commitmsg

import (
	"os/exec"
	"syscall"
)

// setProcessGroup runs the CLI in its own group so a timeout also stops the
// helpers it spawned (node, sandboxes), not just the launcher.
func setProcessGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
}
