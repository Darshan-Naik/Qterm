package main

import "qterm/internal/keepawake"

// KeepAwakeActive reports whether the machine is held awake.
func (a *App) KeepAwakeActive() bool {
	return keepawake.Active()
}

// SetKeepAwake turns idle/sleep inhibit on or off.
func (a *App) SetKeepAwake(on bool) error {
	err := keepawake.Set(on)
	a.refreshTrayMenu()
	return err
}
