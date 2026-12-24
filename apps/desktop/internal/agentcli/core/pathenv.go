package core

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var ensureUserPathOnce sync.Once

// EnsureUserPath merges the GUI process PATH with the user's login-shell PATH
// and common install prefixes (Homebrew, ~/.local/bin, …).
//
// Finder/Dock-launched .apps inherit a minimal PATH (/usr/bin:/bin:…), so
// exec.LookPath misses CLIs the user installed for Terminal.app. Call once
// at process start before Available()/Install checks.
func EnsureUserPath() {
	ensureUserPathOnce.Do(func() {
		parts := append([]string{os.Getenv("PATH"), loginShellPATH()}, commonUserBinDirs()...)
		os.Setenv("PATH", mergePATH(parts...))
	})
}

func commonUserBinDirs() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = ""
	}
	dirs := make([]string, 0, 16)
	if home != "" {
		dirs = append(dirs,
			filepath.Join(home, ".local", "bin"),
			filepath.Join(home, "bin"),
			filepath.Join(home, "go", "bin"),
			filepath.Join(home, ".cargo", "bin"),
			filepath.Join(home, ".bun", "bin"),
			filepath.Join(home, ".yarn", "bin"),
			filepath.Join(home, ".fnm", "current", "bin"),
			filepath.Join(home, ".volta", "bin"),
			filepath.Join(home, ".asdf", "shims"),
			filepath.Join(home, ".local", "share", "mise", "shims"),
			filepath.Join(home, ".local", "share", "pnpm"),
		)
		// Shells often load nvm lazily, so its node is not on the captured PATH.
		if nvm := nvmDefaultBin(home); nvm != "" {
			dirs = append(dirs, nvm)
		}
	}
	if runtime.GOOS == "darwin" {
		dirs = append(dirs,
			"/opt/homebrew/bin",
			"/opt/homebrew/sbin",
			"/usr/local/bin",
			"/usr/local/sbin",
		)
	}
	return dirs
}

// nvmDefaultBin is the bin folder of the node nvm would pick in a new shell:
// the version its default alias names, or the newest one installed. An alias
// may name another alias ("lts/*" -> "lts/krypton") or only part of a version
// ("22"), so it is followed and then matched against what is installed.
func nvmDefaultBin(home string) string {
	root := filepath.Join(home, ".nvm", "versions", "node")
	entries, err := os.ReadDir(root)
	if err != nil {
		return ""
	}
	installed := make([]string, 0, len(entries))
	for _, e := range entries {
		if nodeVersionRe.MatchString(e.Name()) {
			installed = append(installed, e.Name())
		}
	}
	if len(installed) == 0 {
		return ""
	}
	sort.Slice(installed, func(i, j int) bool { return newerVersion(installed[i], installed[j]) })
	pick := installed[0]
	if want := nvmAlias(home, "default"); want != "" {
		for _, v := range installed {
			if v == want || strings.HasPrefix(v, want+".") {
				pick = v
				break
			}
		}
	}
	return filepath.Join(root, pick, "bin")
}

// nodeVersionRe matches a whole or partial node version, "v" optional.
var nodeVersionRe = regexp.MustCompile(`^v?\d+(\.\d+)*$`)

// nvmAliasHops bounds how many aliases one may lead through.
const nvmAliasHops = 4

// nvmAlias follows an nvm alias to the version it names ("v22", "v22.11.0"),
// or "" when it names none.
func nvmAlias(home, name string) string {
	for hop := 0; hop < nvmAliasHops; hop++ {
		b, err := os.ReadFile(filepath.Join(home, ".nvm", "alias", filepath.FromSlash(name)))
		if err != nil {
			return ""
		}
		name = strings.TrimSpace(string(b))
		if nodeVersionRe.MatchString(name) {
			return "v" + strings.TrimPrefix(name, "v")
		}
		if name == "" || strings.Contains(name, "..") {
			return ""
		}
	}
	return ""
}

// newerVersion reports whether dotted version a is newer than b.
func newerVersion(a, b string) bool {
	pa := strings.Split(strings.TrimPrefix(a, "v"), ".")
	pb := strings.Split(strings.TrimPrefix(b, "v"), ".")
	for i := 0; i < max(len(pa), len(pb)); i++ {
		var na, nb int
		if i < len(pa) {
			na, _ = strconv.Atoi(pa[i])
		}
		if i < len(pb) {
			nb, _ = strconv.Atoi(pb[i])
		}
		if na != nb {
			return na > nb
		}
	}
	return false
}

// loginShellPATH asks the user's login shell for PATH (covers .zprofile / .zshrc exports).
func loginShellPATH() string {
	shell := os.Getenv("SHELL")
	if shell == "" {
		if runtime.GOOS == "darwin" {
			shell = "/bin/zsh"
		} else {
			shell = "/bin/bash"
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
	defer cancel()

	// -l: login (zprofile/profile). -i: interactive (.zshrc) — many PATH tweaks live there.
	// printf avoids trailing newlines from echo.
	cmd := exec.CommandContext(ctx, shell, "-lic", `printf '%s' "$PATH"`)
	cmd.Env = minimalEnvForShell()
	out, err := cmd.Output()
	if err != nil || len(out) == 0 {
		// Non-interactive login fallback.
		cmd = exec.CommandContext(ctx, shell, "-lc", `printf '%s' "$PATH"`)
		cmd.Env = minimalEnvForShell()
		out, err = cmd.Output()
		if err != nil || len(out) == 0 {
			return ""
		}
	}
	return strings.TrimSpace(string(out))
}

func minimalEnvForShell() []string {
	home, _ := os.UserHomeDir()
	env := []string{
		"HOME=" + home,
		"USER=" + os.Getenv("USER"),
		"LOGNAME=" + os.Getenv("LOGNAME"),
		"TMPDIR=" + os.TempDir(),
		"TERM=dumb",
		"LANG=" + firstNonEmpty(os.Getenv("LANG"), "en_US.UTF-8"),
	}
	if shell := os.Getenv("SHELL"); shell != "" {
		env = append(env, "SHELL="+shell)
	}
	return env
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func mergePATH(parts ...string) string {
	seen := make(map[string]struct{}, 64)
	out := make([]string, 0, 64)
	add := func(chunk string) {
		for _, p := range strings.Split(chunk, string(os.PathListSeparator)) {
			p = strings.TrimSpace(p)
			if p == "" {
				continue
			}
			if _, ok := seen[p]; ok {
				continue
			}
			seen[p] = struct{}{}
			out = append(out, p)
		}
	}
	for _, part := range parts {
		add(part)
	}
	return strings.Join(out, string(os.PathListSeparator))
}
