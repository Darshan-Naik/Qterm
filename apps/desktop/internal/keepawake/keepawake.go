// Package keepawake holds a process-level idle/sleep inhibit so the machine
// stays awake while Qterm is open with the feature on.
package keepawake

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	mu      sync.Mutex
	active  bool
	cmd     *exec.Cmd
	lastErr error
	// lidWanted: a hold also blocks lid-closed sleep (needs the admin rule).
	lidWanted bool
	// lidHeld records a pmset flag we set, so we only ever clear our own.
	lidHeld bool
	// lidMark is a file that exists while that flag is ours: a crash leaves the
	// flag on with nobody to clear it, and the next launch has to know.
	lidMark string
	// batteryLow holds the lid back until power returns. A closed laptop kept
	// awake on battery runs until it is flat, and that in a bag is worse than
	// an agent's turn cut short. Idle sleep stays blocked.
	batteryLow bool
	watch      *time.Timer
	onChange   func(active bool)
)

const (
	batteryCheckEvery = 30 * time.Second
	lowBattery        = 10 // percent
)

// Init takes the folder the app keeps its files in, and clears a lid-closed
// hold a crashed run left behind: a machine that never sleeps again is far
// worse than one that sleeps early.
func Init(dir string) {
	mu.Lock()
	defer mu.Unlock()
	lidMark = filepath.Join(dir, "lid-held")
	if _, err := os.Stat(lidMark); err == nil && !lidHeld && setLidSleepDisabled(false) {
		_ = os.Remove(lidMark)
	}
}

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
	if on {
		watchBatteryLocked()
	} else if watch != nil {
		watch.Stop()
		watch = nil
	}
	setLidHeldLocked(on && !batteryLow)
}

func setLidHeldLocked(on bool) {
	if on == lidHeld {
		return
	}
	if on {
		// Marked first: a crash between the two is cleared for nothing.
		markLidLocked(true)
		if !setLidSleepDisabled(true) {
			markLidLocked(false)
			return
		}
	} else if setLidSleepDisabled(false) {
		markLidLocked(false)
	}
	lidHeld = on
}

func markLidLocked(on bool) {
	switch {
	case lidMark == "":
	case on:
		_ = os.WriteFile(lidMark, nil, 0o600)
	default:
		_ = os.Remove(lidMark)
	}
}

// watchBatteryLocked looks at the battery now and while the lid is to be held.
func watchBatteryLocked() {
	batteryLow = isBatteryLow(readBattery())
	if watch != nil {
		watch.Stop()
	}
	watch = time.AfterFunc(batteryCheckEvery, func() {
		mu.Lock()
		defer mu.Unlock()
		if watch == nil || !active || !lidWanted {
			return
		}
		holdLidLocked(true)
	})
}

var batteryPercent = regexp.MustCompile(`(\d+)%`)

// isBatteryLow reads `pmset -g batt`.
func isBatteryLow(report string) bool {
	if !strings.Contains(report, "Battery Power") {
		return false
	}
	m := batteryPercent.FindStringSubmatch(report)
	if m == nil {
		return false
	}
	n, err := strconv.Atoi(m[1])
	return err == nil && n <= lowBattery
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
		// Hold idle, disk and system sleep until this process ends. The display
		// may still turn off: work goes on without it.
		c := exec.Command("caffeinate", "-ims", "-w", fmt.Sprintf("%d", os.Getpid()))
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
