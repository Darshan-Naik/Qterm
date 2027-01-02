//go:build !windows

package agentupdate

import (
	"path/filepath"
	"syscall"
)

func pathWritable(p string) bool {
	const wOK = 0x2
	return syscall.Access(p, wOK) == nil && syscall.Access(filepath.Dir(p), wOK) == nil
}
