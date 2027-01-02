//go:build windows

package update

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"syscall"

	"golang.org/x/sys/windows"
)

// Apply starts a detached PowerShell helper that replaces this installed
// Windows folder once Qterm has quit.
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
	script, err := writeWindowsApplyScript(dir)
	if err != nil {
		return err
	}
	ps := "powershell.exe"
	if p, err := exec.LookPath(ps); err == nil {
		ps = p
	}
	cmd := exec.Command(
		ps,
		"-NoProfile",
		"-ExecutionPolicy", "Bypass",
		"-WindowStyle", "Hidden",
		"-File", script,
		"-TargetPid", strconv.Itoa(os.Getpid()),
		"-Archive", archivePath,
		"-AppDir", installDir,
		"-After", string(after),
	)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: windows.DETACHED_PROCESS | windows.CREATE_NEW_PROCESS_GROUP | windows.CREATE_NO_WINDOW,
	}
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
