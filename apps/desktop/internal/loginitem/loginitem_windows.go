//go:build windows

package loginitem

import (
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

const runKey = `Software\Microsoft\Windows\CurrentVersion\Run`
const valueName = "Qterm"

func packaged() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	lower := strings.ToLower(filepath.Clean(exe))
	return !strings.Contains(lower, `\go-build`) && !strings.HasSuffix(lower, `.test.exe`)
}

func get() Status {
	if !packaged() {
		return Status{Supported: false, Enabled: false}
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return Status{Supported: true, Enabled: false}
	}
	defer k.Close()
	_, _, err = k.GetStringValue(valueName)
	return Status{Supported: true, Enabled: err == nil}
}

func set(enabled bool) Status {
	if !packaged() {
		return Status{Supported: false, Enabled: false}
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.SET_VALUE|registry.QUERY_VALUE)
	if err != nil {
		return Status{Supported: true, Enabled: false}
	}
	defer k.Close()
	if !enabled {
		_ = k.DeleteValue(valueName)
		return get()
	}
	exe, err := os.Executable()
	if err != nil {
		return get()
	}
	_ = k.SetStringValue(valueName, `"`+exe+`" --launched-at-login`)
	return get()
}
