//go:build windows

package sharedmcp

import (
	"errors"
	"os"
	"os/exec"
	"syscall"

	"golang.org/x/sys/windows"
)

func tryLockFile(f *os.File) (locked bool, retry bool, err error) {
	var ol windows.Overlapped
	err = windows.LockFileEx(
		windows.Handle(f.Fd()),
		windows.LOCKFILE_EXCLUSIVE_LOCK|windows.LOCKFILE_FAIL_IMMEDIATELY,
		0, 1, 0, &ol,
	)
	if err == nil {
		return true, false, nil
	}
	if errors.Is(err, windows.ERROR_LOCK_VIOLATION) {
		return false, true, nil
	}
	return false, false, err
}

func setProcGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: windows.CREATE_NEW_PROCESS_GROUP | windows.CREATE_NO_WINDOW,
	}
}

func signalProcGroup(cmd *exec.Cmd, _ os.Signal) {
	killProcGroup(cmd)
}

func killProcGroup(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = cmd.Process.Kill()
}

func processExitCode(ps *os.ProcessState, err error) (int, error) {
	if ps != nil {
		if code := ps.ExitCode(); code >= 0 {
			return code, nil
		}
	}
	return 1, err
}
