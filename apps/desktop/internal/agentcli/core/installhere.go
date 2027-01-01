package core

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Installing an agent where what its installer needs may be missing: a fresh
// server has no Node, and often no curl.

//go:embed install-agent.sh
var installAgentScript string

// InstallCommandHere is the command that installs a's CLI on this computer: the
// agent's own, by way of a script that offers what it needs first when this
// computer hasn't got it.
func InstallCommandHere(dataDir string, a Adapter) string {
	command := CLIInstallCommand(a)
	tool := installerNeeds(command)
	if tool == "" || (hasTool(tool) && !(tool == "npm" && npmNeedsRoot())) {
		return command
	}
	path := filepath.Join(ScriptsDir(dataDir), "install-agent.sh")
	if err := os.WriteFile(path, []byte(installAgentScript), 0o755); err != nil {
		return command
	}
	return "sh " + ShellQuote(path) + " " + ShellQuote(a.Name()) + " " + tool + " " + ShellQuote(command)
}

// installerNeeds is the program an install command can't do without.
func installerNeeds(command string) string {
	for _, tool := range []string{"npm", "pipx", "brew"} {
		if strings.HasPrefix(command, tool+" ") {
			return tool
		}
	}
	if strings.Contains(command, "curl ") {
		return "curl"
	}
	return ""
}

func hasTool(name string) bool {
	_, ok := LookPath([]string{name})
	return ok
}

// npmNeedsRoot reports that npm would put global packages where only root can
// write, as the Node of a Linux distribution does.
func npmNeedsRoot() bool {
	out, err := exec.Command("npm", "prefix", "-g").Output()
	if err != nil {
		return false
	}
	dir := filepath.Join(strings.TrimSpace(string(out)), "lib")
	if nested := filepath.Join(dir, "node_modules"); isFolder(nested) {
		dir = nested
	}
	probe, err := os.CreateTemp(dir, ".qterm-*")
	if err != nil {
		return os.IsPermission(err)
	}
	_ = probe.Close()
	_ = os.Remove(probe.Name())
	return false
}

func isFolder(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.IsDir()
}
