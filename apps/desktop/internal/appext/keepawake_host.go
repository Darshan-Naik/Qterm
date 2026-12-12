package appext

import "qterm/internal/keepawake"

func keepAwakeActive() bool {
	return keepawake.Active()
}

func keepAwakeSet(on bool) error {
	return keepawake.Set(on)
}
