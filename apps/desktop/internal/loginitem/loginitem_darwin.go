//go:build darwin

package loginitem

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Packaged builds only: a bare `go run` / `wails3 dev` binary would register
// the wrong path under Login Items.
func packaged() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	return strings.Contains(filepath.Clean(exe), ".app/Contents/MacOS/")
}

func label() string {
	return "com.qterm.login"
}

func plistPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Library", "LaunchAgents", label()+".plist")
}

func appBundlePath() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	// …/Qterm.app/Contents/MacOS/q-term → …/Qterm.app
	dir := filepath.Dir(exe)
	if filepath.Base(dir) != "MacOS" {
		return ""
	}
	contents := filepath.Dir(dir)
	if filepath.Base(contents) != "Contents" {
		return ""
	}
	return filepath.Dir(contents)
}

func get() Status {
	if !packaged() {
		return Status{Supported: false, Enabled: false}
	}
	path := plistPath()
	if path == "" {
		return Status{Supported: true, Enabled: false}
	}
	_, err := os.Stat(path)
	return Status{Supported: true, Enabled: err == nil}
}

func set(enabled bool) Status {
	if !packaged() {
		return Status{Supported: false, Enabled: false}
	}
	path := plistPath()
	if path == "" {
		return Status{Supported: true, Enabled: false}
	}
	if !enabled {
		_ = exec.Command("launchctl", "unload", path).Run()
		_ = os.Remove(path)
		return get()
	}
	bundle := appBundlePath()
	if bundle == "" {
		return Status{Supported: true, Enabled: false}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return get()
	}
	body := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>` + label() + `</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/open</string>
    <string>-a</string>
    <string>` + bundle + `</string>
    <string>--args</string>
    <string>--launched-at-login</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
`
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		return get()
	}
	_ = exec.Command("launchctl", "load", "-w", path).Run()
	return get()
}
