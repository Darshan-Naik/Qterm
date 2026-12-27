package appext

import "qterm/internal/config"

// keepAwakeModeOf reads what an extension asked for as one of the app's modes.
// mode wins over the plain switch when it names one.
func keepAwakeModeOf(on bool, mode string) string {
	switch mode {
	case "on", "active", "display", config.KeepAwakeAlways:
		return config.KeepAwakeAlways
	case "agent", config.KeepAwakeAgents:
		return config.KeepAwakeAgents
	case "":
		if on {
			return config.KeepAwakeAlways
		}
	}
	return config.KeepAwakeOff
}

// setKeepAwake changes the app's own setting, so the menus show it and the
// next agent turn doesn't undo it.
func (h *Host) setKeepAwake(mode string) error {
	if h.cb == nil {
		return hostFail("The app is not ready.")
	}
	return h.cb.SetKeepAwake(mode)
}

func (h *Host) keepAwakeStatus() (any, error) {
	if h.cb == nil {
		return nil, hostFail("The app is not ready.")
	}
	return h.cb.KeepAwakeStatus(), nil
}
