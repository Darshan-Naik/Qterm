//go:build darwin

package keepawake

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
)

const (
	pmsetBin    = "/usr/bin/pmset"
	sudoBin     = "/usr/bin/sudo"
	sudoersFile = "/etc/sudoers.d/qterm-keepawake"
)

// LidClosedState reports whether the one-time admin rule for lid-closed sleep is installed.
func LidClosedState() string {
	if probeLidRule() {
		return "granted"
	}
	return "unset"
}

// AuthorizeLidClosed asks for an admin password once and installs a NOPASSWD pmset rule.
func AuthorizeLidClosed() (ok bool, message string) {
	if probeLidRule() {
		return true, ""
	}
	uid := os.Getuid()
	if uid < 0 {
		return false, "Could not determine the current user."
	}
	// Rule names the user by uid so no username escaping is needed.
	rule := fmt.Sprintf("#%d ALL=(root) NOPASSWD: %s -a disablesleep 0, %s -a disablesleep 1", uid, pmsetBin, pmsetBin)
	staged := sudoersFile + ".tmp"
	shell := fmt.Sprintf(
		"/bin/mkdir -p /etc/sudoers.d && /usr/bin/printf '%%s\\n' '%s' > %s && /bin/chmod 0440 %s && /usr/sbin/visudo -cf %s && /bin/mv -f %s %s",
		strings.ReplaceAll(rule, `'`, `'\''`),
		staged, staged, staged, staged, sudoersFile,
	)
	prompt := "Qterm needs permission to keep this Mac awake while the lid is closed."
	script := fmt.Sprintf(
		`do shell script %s with prompt %s with administrator privileges`,
		appleQuote(shell+` || { /bin/rm -f `+staged+`; exit 1; }`),
		appleQuote(prompt),
	)
	out, err := exec.Command("/usr/bin/osascript", "-e", script).CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if msg == "" {
			msg = "Could not allow lid-closed keep awake."
		}
		return false, msg
	}
	if !probeLidRule() {
		return false, "The permission did not stick. Try again."
	}
	return true, ""
}

// probeLidRule asks sudo whether the rule allows pmset without running it:
// running pmset here would switch lid-closed sleep back on under an active
// keep awake, and the Permissions page polls this.
func probeLidRule() bool {
	if _, err := os.Stat(sudoersFile); err != nil {
		return false
	}
	return exec.Command(sudoBin, "-n", "-l", pmsetBin, "-a", "disablesleep", "1").Run() == nil
}

// setLidSleepDisabled flips lid-closed sleep when the admin rule is installed.
// Without the rule keep awake still blocks idle sleep, so this is best effort.
// Reports whether pmset took the change.
func setLidSleepDisabled(disabled bool) bool {
	if !probeLidRule() {
		return false
	}
	value := "0"
	if disabled {
		value = "1"
	}
	return exec.Command(sudoBin, "-n", pmsetBin, "-a", "disablesleep", value).Run() == nil
}

// readBattery is what the system says about power.
func readBattery() string {
	out, _ := exec.Command(pmsetBin, "-g", "batt").Output()
	return string(out)
}

func appleQuote(value string) string {
	escaped := strings.ReplaceAll(value, `\`, `\\`)
	escaped = strings.ReplaceAll(escaped, `"`, `\"`)
	return `"` + escaped + `"`
}
