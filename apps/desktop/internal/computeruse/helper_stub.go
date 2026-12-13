//go:build !darwin

package computeruse

import (
	"os"
	"path/filepath"
)

// On Linux CI and non-macOS hosts, the Swift helper is absent. Discovery still
// accepts an explicit override or a locally built Go stub binary so the
// protocol and control tools can be exercised without macOS.

const helperBinary = "qterm-computer-use"
const stubBinary = "qterm-helper-stub"

func findHelper() string {
	candidates := []string{}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(dir, "helpers", helperBinary),
			filepath.Join(dir, helperBinary),
			filepath.Join(dir, stubBinary),
			filepath.Join(dir, "helpers", stubBinary),
		)
	}
	if wd, err := os.Getwd(); err == nil {
		candidates = append(candidates,
			filepath.Join(wd, "build", "native", helperBinary),
			filepath.Join(wd, "build", "native", stubBinary),
			filepath.Join(wd, "apps", "desktop", "build", "native", helperBinary),
			filepath.Join(wd, "apps", "desktop", "build", "native", stubBinary),
		)
	}
	for _, path := range candidates {
		if st, err := os.Stat(path); err == nil && !st.IsDir() {
			return path
		}
	}
	return ""
}
