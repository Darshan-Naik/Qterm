package main

import (
	"qterm/internal/computeruse"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/helperproc"
)

func (a *App) startComputerUse() {
	if a.store == nil {
		return
	}
	a.computer = computeruse.New(a.store.DataDir())
}

func (a *App) stopComputerUse() {
	if a.computer != nil {
		a.computer.Stop()
	}
}

// ComputerUseEnabled is true when the user switched computer use on and the
// native helper is actually present; agents aren't shown tools that would
// only fail.
func (h *controlHost) ComputerUseEnabled() bool {
	if h.app == nil || h.app.store == nil {
		return false
	}
	return config.BoolOr(h.app.store.Get().ComputerUse, false) && h.app.computerUseAvailable()
}

// computerUseAvailable reports whether the computer-use helper is installed.
func (a *App) computerUseAvailable() bool {
	return a.computer != nil && a.computer.Available()
}

func (h *controlHost) ComputerCall(_ string, method string, params map[string]any) (map[string]any, error) {
	if h.app.computer == nil {
		h.app.startComputerUse()
	}
	if h.app.computer == nil {
		return nil, control.Fail("Computer use is not available.")
	}
	out, err := h.app.computer.Call(method, params)
	if err != nil {
		if he, ok := err.(*helperproc.Error); ok {
			return nil, control.Fail(he.Message)
		}
		return nil, err
	}
	return out, nil
}
