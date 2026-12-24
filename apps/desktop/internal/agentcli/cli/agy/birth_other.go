//go:build !darwin

package agy

import (
	"os"
	"time"
)

// fileBirth is when a file last changed: creation time isn't portable.
func fileBirth(info os.FileInfo) time.Time {
	return info.ModTime()
}
