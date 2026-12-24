//go:build !darwin

package keepawake

// LidClosedState is unsupported off macOS.
func LidClosedState() string {
	return "unsupported"
}

// AuthorizeLidClosed is a no-op off macOS.
func AuthorizeLidClosed() (ok bool, message string) {
	return true, ""
}

func setLidSleepDisabled(bool) bool { return false }

func readBattery() string { return "" }
