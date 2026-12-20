//go:build darwin

package agy

import (
	"os"
	"syscall"
	"time"
)

// fileBirth is when a file was created, else when it last changed.
func fileBirth(info os.FileInfo) time.Time {
	if st, ok := info.Sys().(*syscall.Stat_t); ok && st.Birthtimespec.Sec > 0 {
		return time.Unix(st.Birthtimespec.Sec, st.Birthtimespec.Nsec)
	}
	return info.ModTime()
}
