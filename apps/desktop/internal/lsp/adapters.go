package lsp

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"qterm/internal/shellenv"
)

type adapter interface {
	id() string
	languages() []string
	// detect answers "can this run here at all?"; false is the unavailable
	// state, distinct from an install or launch failure.
	detect(projectPath string) (ok bool, detail string)
	// resolve installs the server when needed and returns how to launch it.
	resolve(ctx resolveContext) (LaunchSpec, error)
}

type resolveContext struct {
	projectPath string
	// dataDir is per project, for servers that keep workspace state (jdtls).
	dataDir string
	// sharedDir holds installs every project shares.
	sharedDir  string
	onProgress func(string)
}

// registry is the set of servers the manager can start; tests swap it.
var registry = []adapter{goplsAdapter{}, typescriptAdapter{}, jdtlsAdapter{}}

func adapters() []adapter {
	return registry
}

func adapterForLanguage(languageID string) adapter {
	for _, a := range adapters() {
		for _, id := range a.languages() {
			if id == languageID {
				return a
			}
		}
	}
	return nil
}

type goplsAdapter struct{}

func (goplsAdapter) id() string { return "gopls" }
func (goplsAdapter) languages() []string {
	return []string{"go"}
}
func (goplsAdapter) detect(projectPath string) (bool, string) {
	if whichIn("gopls", projectPath) != "" || whichIn("go", projectPath) != "" {
		return true, ""
	}
	return false, "Go toolchain not found on PATH"
}
func (goplsAdapter) resolve(ctx resolveContext) (LaunchSpec, error) {
	bin := whichIn("gopls", ctx.projectPath)
	if bin == "" {
		goBin := whichIn("go", ctx.projectPath)
		if goBin == "" {
			return LaunchSpec{}, fmt.Errorf("Go toolchain not found on PATH")
		}
		ctx.onProgress("Installing gopls…")
		cmd := exec.Command(goBin, "install", "golang.org/x/tools/gopls@latest")
		cmd.Env = shellenv.Env(ctx.projectPath)
		out, err := cmd.CombinedOutput()
		if err != nil {
			return LaunchSpec{}, fmt.Errorf("go install gopls failed: %s", trimErr(out))
		}
		bin = whichIn("gopls", ctx.projectPath)
		if bin == "" {
			if gobin := goEnv(goBin, "GOBIN"); gobin != "" {
				candidate := filepath.Join(gobin, "gopls")
				if fileExists(candidate) {
					bin = candidate
				}
			}
			if bin == "" {
				if gopath := goEnv(goBin, "GOPATH"); gopath != "" {
					candidate := filepath.Join(gopath, "bin", "gopls")
					if fileExists(candidate) {
						bin = candidate
					}
				}
			}
		}
		if bin == "" {
			return LaunchSpec{}, fmt.Errorf("gopls installed but could not be located")
		}
	}
	return LaunchSpec{Command: bin}, nil
}

// whichIn finds bin on the folder's login-shell PATH, then the app's.
func whichIn(bin, dir string) string {
	return shellenv.LookPath(bin, dir)
}

func goEnv(goBin, key string) string {
	out, err := exec.Command(goBin, "env", key).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func fileExists(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}

// trimErr is what a failed command said, short of a runaway one.
func trimErr(out []byte) string {
	s := strings.TrimSpace(string(out))
	if len(s) > maxDetailBytes {
		return s[:maxDetailBytes]
	}
	return s
}

// LanguageIDForPath is the protocol's language id for a file, or "" when no
// server here takes it. TypeScript's servers parse JSX only in documents
// opened as one of the "react" ids, so .tsx and .jsx have their own.
func LanguageIDForPath(path string) string {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".ts", ".mts", ".cts":
		return "typescript"
	case ".tsx":
		return "typescriptreact"
	case ".js", ".mjs", ".cjs":
		return "javascript"
	case ".jsx":
		return "javascriptreact"
	case ".go":
		return "go"
	case ".java":
		return "java"
	default:
		return ""
	}
}
