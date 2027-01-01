package core

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestInstallerNeeds(t *testing.T) {
	for command, want := range map[string]string{
		"npm install -g @openai/codex":                           "npm",
		"sh -c 'curl -fsSL https://claude.ai/install.sh | bash'": "curl",
		"pipx install aider-chat":                                "pipx",
		"brew install block-goose-cli":                           "brew",
		"":                                                       "",
		"powershell -c x":                                        "",
	} {
		if got := installerNeeds(command); got != want {
			t.Errorf("%q needs %q, want %q", command, got, want)
		}
	}
}

// run goes through the script with only the programs given, saying answer.
func run(t *testing.T, home, answer string, programs map[string]string, args ...string) (string, error) {
	t.Helper()
	bin := t.TempDir()
	for _, name := range []string{"sh", "id", "uname", "ls", "mktemp", "rm", "mkdir", "mv", "ln", "grep", "tar", "dirname", "cat"} {
		if path, err := exec.LookPath(name); err == nil {
			_ = os.Symlink(path, filepath.Join(bin, name))
		}
	}
	for name, body := range programs {
		if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"+body), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	script := filepath.Join(t.TempDir(), "s.sh")
	_ = os.WriteFile(script, []byte(installAgentScript), 0o755)
	cmd := exec.Command("/bin/sh", append([]string{script}, args...)...)
	cmd.Env, cmd.Stdin = []string{"HOME=" + home, "PATH=" + bin}, strings.NewReader(answer+"\n")
	out, err := cmd.CombinedOutput()
	return string(out), err
}

func TestInstallScript(t *testing.T) {
	npm := func(prefix string) string {
		return `if [ "$1" = prefix ]; then echo ` + prefix + `; else echo "npm $*"; fi`
	}
	own, locked := t.TempDir(), t.TempDir()
	_ = os.MkdirAll(filepath.Join(own, "lib", "node_modules"), 0o755)
	_ = os.MkdirAll(filepath.Join(locked, "lib", "node_modules"), 0o755)
	_ = os.Chmod(filepath.Join(locked, "lib", "node_modules"), 0o555)
	home := t.TempDir()
	for name, tc := range map[string]struct {
		answer   string
		programs map[string]string
		tool     string
		fails    bool
		want     string
	}{
		"all there":             {"", map[string]string{"npm": npm(own)}, "npm", false, "npm install -g x\n"},
		"npm only root writes":  {"", map[string]string{"npm": npm(locked)}, "npm", false, "npm install -g x --prefix " + home + "/.local"},
		"no node, and declined": {"n", map[string]string{"curl": "echo fetched"}, "npm", true, "needs Node.js"},
		"a download that isn't what is listed": {"y", map[string]string{
			"curl":      `for a; do out="$a"; done; case "$*" in *SHASUMS*) for s in linux-x64 linux-arm64 darwin-x64 darwin-arm64; do echo "aaaa  node-v24.0.0-$s.tar.gz"; done > "$out";; *) echo bad > "$out";; esac`,
			"sha256sum": "echo 'bbbb  file'",
		}, "npm", true, "isn't what nodejs.org lists"},
		"no curl, no admin": {"y", nil, "curl", true, "needs an administrator"},
		"no homebrew":       {"", nil, "brew", true, "https://brew.sh"},
	} {
		if name == "npm only root writes" && os.Geteuid() == 0 {
			continue
		}
		out, err := run(t, home, tc.answer, tc.programs, "Thing", tc.tool, "npm install -g x")
		if (err != nil) != tc.fails || !strings.Contains(out, tc.want) {
			t.Errorf("%s: %v\n%s", name, err, out)
		}
	}
	if _, err := os.Stat(filepath.Join(home, ".local", "share", "qterm-node")); err == nil {
		t.Error("kept a download that was refused")
	}
}
