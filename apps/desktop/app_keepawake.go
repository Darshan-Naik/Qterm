package main

import (
	"sync"
	"time"

	"qterm/internal/config"
	"qterm/internal/keepawake"
)

// keepAwakeRelease is how long after the last agent goes quiet before the
// machine may sleep in agents mode. With the lid closed, letting go is
// sleeping, so this outlasts the gap between two turns.
const keepAwakeRelease = 60 * time.Second

// KeepAwakeStatus is what the keep awake button and settings show.
type KeepAwakeStatus struct {
	// Mode is off | agents | always.
	Mode string `json:"mode"`
	// Active is true while the machine is actually held awake.
	Active bool `json:"active"`
	// Lid: a hold also keeps the machine awake with the lid closed.
	Lid bool `json:"lid"`
	// LidAvailable is true once the one-time admin rule is installed.
	LidAvailable bool `json:"lidAvailable"`
	// LidSupported is false off macOS.
	LidSupported bool `json:"lidSupported"`
}

type keepAwakeState struct {
	// mu is held from working out whether to hold to doing it, so an old
	// answer can't undo a newer one.
	mu      sync.Mutex
	release *time.Timer
}

// startKeepAwake applies the saved mode and lid choice at launch.
func (a *App) startKeepAwake() {
	keepawake.OnChange(func(bool) { a.emitKeepAwake() })
	keepawake.Init(a.store.DataDir())
	keepawake.SetLid(a.store.Get().KeepAwakeLid)
	a.syncKeepAwake()
}

func (a *App) keepAwakeMode() string {
	if a.store == nil {
		return config.DefaultKeepAwakeMode
	}
	return config.NormalizeKeepAwakeMode(a.store.Get().KeepAwakeMode)
}

// KeepAwakeStatus reports the mode and whether the machine is held right now.
func (a *App) KeepAwakeStatus() KeepAwakeStatus {
	state := keepawake.LidClosedState()
	return KeepAwakeStatus{
		Mode:         a.keepAwakeMode(),
		Active:       keepawake.Active(),
		Lid:          keepawake.LidWanted(),
		LidAvailable: state == "granted",
		LidSupported: state != "unsupported",
	}
}

func (a *App) emitKeepAwake() {
	status := a.KeepAwakeStatus()
	a.emit("keepawake:changed", status)
	if a.appext != nil {
		a.appext.EmitEvent("keepAwake.changed", status, "system:read")
	}
	a.refreshTrayMenu()
}

// SetKeepAwakeMode picks off | agents | always and applies it at once.
func (a *App) SetKeepAwakeMode(mode string) (KeepAwakeStatus, error) {
	mode = config.NormalizeKeepAwakeMode(mode)
	if err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.KeepAwakeMode = mode
	}); err != nil {
		return a.KeepAwakeStatus(), err
	}
	// A mode picked by hand takes hold in both directions now: the release
	// grace bridges agent turns, not a switch from always to agents.
	err := a.syncKeepAwakeNow(true)
	a.emitKeepAwake()
	return a.KeepAwakeStatus(), err
}

// SetKeepAwakeLid chooses whether a hold also covers the lid being closed.
func (a *App) SetKeepAwakeLid(on bool) (KeepAwakeStatus, error) {
	if err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.KeepAwakeLid = on
	}); err != nil {
		return a.KeepAwakeStatus(), err
	}
	keepawake.SetLid(on)
	a.emitKeepAwake()
	return a.KeepAwakeStatus(), nil
}

// KeepAwakeActive reports whether the machine is held awake.
func (a *App) KeepAwakeActive() bool {
	return keepawake.Active()
}

// SetKeepAwake switches between always and off (palette, shortcut, tray).
func (a *App) SetKeepAwake(on bool) error {
	mode := config.KeepAwakeOff
	if on {
		mode = config.KeepAwakeAlways
	}
	_, err := a.SetKeepAwakeMode(mode)
	a.refreshTrayMenu()
	return err
}

// syncKeepAwake looks again at whether to hold, without holding up the caller:
// taking the hold starts a process, and may ask sudo.
func (a *App) syncKeepAwake() {
	go func() { _ = a.syncKeepAwakeNow(false) }()
}

// syncKeepAwakeNow takes or lets go of the hold for the current mode. In
// agents mode a release waits keepAwakeRelease unless immediate is set.
func (a *App) syncKeepAwakeNow(immediate bool) error {
	a.keepAwake.mu.Lock()
	defer a.keepAwake.mu.Unlock()
	if a.shuttingDown {
		return nil
	}
	mode := a.keepAwakeMode()
	// Work left running in the background counts as much as a turn.
	wanted := mode == config.KeepAwakeAlways || (mode == config.KeepAwakeAgents && a.activity.AnyAtWork())
	if !wanted && !immediate && mode == config.KeepAwakeAgents {
		if keepawake.Active() && a.keepAwake.release == nil {
			a.keepAwake.release = time.AfterFunc(keepAwakeRelease, func() { _ = a.syncKeepAwakeNow(true) })
		}
		return nil
	}
	if a.keepAwake.release != nil {
		a.keepAwake.release.Stop()
		a.keepAwake.release = nil
	}
	return keepawake.Set(wanted)
}
