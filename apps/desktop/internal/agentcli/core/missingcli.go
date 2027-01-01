package core

import (
	"os"
	"path/filepath"
)

// missingCLIScript runs before an agent's launch command when its CLI isn't
// on PATH: instead of "command not found" the terminal offers the install.
// Args: binary, message, install command. Exits 0 once the CLI can run.
const missingCLIScript = `#!/bin/sh
if command -v "$1" >/dev/null 2>&1; then exit 0; fi
printf '\033[33m%s\033[0m\n' "$2"
printf 'Install it now? [Y/n] '
read -r a
case "$a" in [nN]*) exit 127;; esac
eval "$3" || exit $?
if ! command -v "$1" >/dev/null 2>&1; then
  printf '\033[33m%s\033[0m\n' "Installed. Open a new terminal to use it."
  exit 127
fi
`

// MissingCLIScriptPath writes the missing-CLI prompt script and returns its path.
func MissingCLIScriptPath(dataDir string) (string, error) {
	dir := ScriptsDir(dataDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, "missing-cli.sh")
	if b, err := os.ReadFile(path); err == nil && string(b) == missingCLIScript {
		return path, nil
	}
	if err := os.WriteFile(path, []byte(missingCLIScript), 0o755); err != nil {
		return "", err
	}
	return path, nil
}

// GuardMissingCLI prefixes a typed launch command with the install prompt
// when the adapter's CLI isn't installed and the app knows how to install it.
func GuardMissingCLI(dataDir string, a Adapter, command string) string {
	if a == nil || command == "" || CLIPresent(a) {
		return command
	}
	install := InstallCommandHere(dataDir, a)
	bins := a.Binaries()
	if install == "" || len(bins) == 0 {
		return command
	}
	script, err := MissingCLIScriptPath(dataDir)
	if err != nil {
		return command
	}
	msg := a.Name() + " isn't installed."
	return "sh " + ShellQuote(script) + " " + ShellQuote(bins[0]) + " " + ShellQuote(msg) + " " +
		ShellQuote(install) + " && " + command
}
