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
	mu            sync.Mutex
	agentsWorking bool
	release       *time.Timer
}

// startKeepAwake applies the saved mode and lid choice at launch.
func (a *App) startKeepAwake() {
	keepawake.OnChange(func(bool) { a.emitKeepAwake() })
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

// setAgentsWorking is fed by the window's view of agent activity.
func (a *App) setAgentsWorking(working bool) {
	a.keepAwake.mu.Lock()
	changed := a.keepAwake.agentsWorking != working
	a.keepAwake.agentsWorking = working
	a.keepAwake.mu.Unlock()
	if changed {
		a.syncKeepAwake()
	}
}

func (a *App) syncKeepAwake() {
	_ = a.syncKeepAwakeNow(false)
}

// syncKeepAwakeNow takes or lets go of the hold for the current mode. In
// agents mode a release waits keepAwakeRelease unless immediate is set.
func (a *App) syncKeepAwakeNow(immediate bool) error {
	mode := a.keepAwakeMode()
	// A chat-view turn counts even when the window hasn't reported it (a
	// background or hidden session), so ask the chat manager directly.
	chatWorking := a.chat != nil && a.chat.AnyWorking()
	a.keepAwake.mu.Lock()
	working := a.keepAwake.agentsWorking || chatWorking
	wanted := mode == config.KeepAwakeAlways || (mode == config.KeepAwakeAgents && working)
	if wanted || immediate || mode != config.KeepAwakeAgents {
		if a.keepAwake.release != nil {
			a.keepAwake.release.Stop()
			a.keepAwake.release = nil
		}
		a.keepAwake.mu.Unlock()
		err := keepawake.Set(wanted)
		a.refreshTrayMenu()
		return err
	}
	if keepawake.Active() && a.keepAwake.release == nil {
		a.keepAwake.release = time.AfterFunc(keepAwakeRelease, func() {
			a.keepAwake.mu.Lock()
			a.keepAwake.release = nil
			a.keepAwake.mu.Unlock()
			_ = a.syncKeepAwakeNow(true)
		})
	}
	a.keepAwake.mu.Unlock()
	return nil
}
