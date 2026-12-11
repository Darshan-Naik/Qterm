//go:build darwin

package computeruse

import (
	"os"
	"path/filepath"
)

const helperBinary = "qterm-computer-use"

func findHelper() string {
	candidates := []string{}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(dir, "helpers", helperBinary),
			filepath.Join(dir, helperBinary),
			filepath.Join(dir, "..", "Resources", "helpers", helperBinary),
		)
	}
	if wd, err := os.Getwd(); err == nil {
		candidates = append(candidates,
			filepath.Join(wd, "build", "native", helperBinary),
			filepath.Join(wd, "apps", "desktop", "build", "native", helperBinary),
		)
	}
	for _, path := range candidates {
		if st, err := os.Stat(path); err == nil && !st.IsDir() {
			return path
		}
	}
	return ""
}
