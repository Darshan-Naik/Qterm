//go:build windows

package agentupdate

import (
	"os"
	"path/filepath"
)

func pathWritable(p string) bool {
	st, err := os.Stat(p)
	if err != nil {
		return false
	}
	// Check read-only attribute and probe parent directory writability with a
	// short-lived temp file so ACLs (e.g. Program Files) are respected.
	if st.Mode()&0o200 == 0 {
		return false
	}
	f, err := os.CreateTemp(filepath.Dir(p), ".qterm-write-*")
	if err != nil {
		return false
	}
	name := f.Name()
	_ = f.Close()
	_ = os.Remove(name)
	return true
}
