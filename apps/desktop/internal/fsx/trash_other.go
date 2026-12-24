//go:build !darwin

package fsx

import (
	"errors"
	"os/exec"
	"strings"
)

// trashPath uses the desktop's own trash, through the tool GNOME, KDE and
// friends all ship.
func trashPath(abs string) error {
	out, err := exec.Command("gio", "trash", "--", abs).CombinedOutput()
	if err == nil {
		return nil
	}
	if msg := strings.TrimSpace(string(out)); msg != "" {
		return errors.New(msg)
	}
	return errors.New("Could not move to the trash")
}
