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
	// lidWanted: a hold also blocks lid-closed sleep (needs the admin rule).
	lidWanted bool
	// lidHeld records a pmset flag we set, so we only ever clear our own.
	lidHeld  bool
	onChange func(active bool)
)

// OnChange registers who hears when the hold is taken or let go. It runs off
// the caller's goroutine, so it may call back into this package.
func OnChange(fn func(active bool)) {
	mu.Lock()
	defer mu.Unlock()
	onChange = fn
}

func notifyLocked() {
	if fn := onChange; fn != nil {
		now := active
		go fn(now)
	}
}

// SetLid chooses whether a hold also keeps the machine awake with the lid closed.
func SetLid(on bool) {
	mu.Lock()
	defer mu.Unlock()
	lidWanted = on
	if active {
		holdLidLocked(on)
	}
}

// LidWanted reports the lid-closed choice.
func LidWanted() bool {
	mu.Lock()
	defer mu.Unlock()
	return lidWanted
}

func holdLidLocked(on bool) {
	if on == lidHeld {
		return
	}
	if on && !setLidSleepDisabled(true) {
		return
	}
	if !on {
		setLidSleepDisabled(false)
	}
	lidHeld = on
}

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
		holdLidLocked(false)
		active = false
		lastErr = nil
		notifyLocked()
		return nil
	}
	if err := startLocked(); err != nil {
		lastErr = err
		return err
	}
	holdLidLocked(lidWanted)
	active = true
	lastErr = nil
	notifyLocked()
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
			holdLidLocked(false)
			notifyLocked()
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
