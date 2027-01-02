//go:build linux

package update

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"syscall"
)

// Apply starts a detached helper that replaces this installed Linux folder once we have quit.
func Apply(archivePath string, after After) error {
	if archivePath == "" {
		return fmt.Errorf("update: installer missing")
	}
	if st, err := os.Stat(archivePath); err != nil || st.Size() == 0 {
		return fmt.Errorf("update: installer missing")
	}
	installDir, ok := RunningInstallDir()
	if !ok {
		return fmt.Errorf("Restart to update is available in the installed app")
	}
	dir, err := CacheDir()
	if err != nil {
		return err
	}
	script, err := writeLinuxApplyScript(dir)
	if err != nil {
		return err
	}
	cmd := exec.Command("/bin/bash", script, strconv.Itoa(os.Getpid()), archivePath, installDir, string(after))
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if out, err := openLog(); err == nil {
		defer out.Close()
		cmd.Stdout, cmd.Stderr = out, out
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("update helper: %w", err)
	}
	_ = cmd.Process.Release()
	return nil
}
