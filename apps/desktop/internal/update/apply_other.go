//go:build !darwin

package update

import "fmt"

// Apply is Mac-only. The helper script is still unit-tested on all OSes.
func Apply(dmgPath string, _ After) error {
	if dmgPath == "" {
		return fmt.Errorf("update: installer missing")
	}
	return fmt.Errorf("Restart to update is available in the installed Mac app")
}
