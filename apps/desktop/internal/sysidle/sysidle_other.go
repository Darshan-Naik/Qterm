//go:build !darwin

package sysidle

import "time"

func idle() (time.Duration, bool) { return 0, false }
func locked() bool                { return false }
