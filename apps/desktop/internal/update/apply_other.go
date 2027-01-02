//go:build !darwin && !linux && !windows

package update

import "fmt"

// Apply is supported on macOS, Linux, and Windows. Helper scripts are still
// unit-tested on all OSes.
func Apply(installerPath string, _ After) error {
	if installerPath == "" {
		return fmt.Errorf("update: installer missing")
	}
	return fmt.Errorf("Restart to update is not available on this platform")
}
