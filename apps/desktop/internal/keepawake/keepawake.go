// Package keepawake holds a process-level idle/sleep inhibit so the machine
// stays awake while Qterm is open with the feature on.
package keepawake

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"sync"
)

var (
	mu      sync.Mutex
	active  bool
	cmd     *exec.Cmd
	lastErr error
)

// Active reports whether keep-awake is currently on.
func Active() bool {
	mu.Lock()
	defer mu.Unlock()
	return active
}

// Set turns keep-awake on or off. Idempotent.
func Set(on bool) error {
	mu.Lock()
	defer mu.Unlock()
	if on == active {
		return lastErr
	}
	if !on {
		stopLocked()
		setLidSleepDisabled(false)
		active = false
		lastErr = nil
		return nil
	}
	if err := startLocked(); err != nil {
		lastErr = err
		return err
	}
	setLidSleepDisabled(true)
	active = true
	lastErr = nil
	return nil
}

func stopLocked() {
	if cmd == nil || cmd.Process == nil {
		cmd = nil
		return
	}
	_ = cmd.Process.Kill()
	_, _ = cmd.Process.Wait()
	cmd = nil
}

func startLocked() error {
	stopLocked()
	c, err := newInhibitCmd()
	if err != nil {
		return err
	}
	if err := c.Start(); err != nil {
		return fmt.Errorf("Could not keep the machine awake: %w", err)
	}
	cmd = c
	go func(proc *exec.Cmd) {
		_ = proc.Wait()
		mu.Lock()
		defer mu.Unlock()
		if cmd == proc {
			cmd = nil
			active = false
			setLidSleepDisabled(false)
		}
	}(c)
	return nil
}

func newInhibitCmd() (*exec.Cmd, error) {
	switch runtime.GOOS {
	case "darwin":
		// Hold idle + display + system sleep until this process ends.
		c := exec.Command("caffeinate", "-dims", "-w", fmt.Sprintf("%d", os.Getpid()))
		return c, nil
	case "linux":
		if path, err := exec.LookPath("systemd-inhibit"); err == nil {
			c := exec.Command(path,
				"--what=idle:sleep",
				"--who=Qterm",
				"--why=Keep awake",
				"--mode=block",
				"sleep", "infinity",
			)
			return c, nil
		}
		return nil, fmt.Errorf("Keep awake needs systemd-inhibit on this Linux host.")
	default:
		return nil, fmt.Errorf("Keep awake is not available on %s.", runtime.GOOS)
	}
}
