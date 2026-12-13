package lsp

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

type adapter interface {
	id() string
	languages() []string
	detect() (ok bool, detail string)
	resolve(projectPath, dataDir string, onProgress func(string)) (LaunchSpec, error)
}

// registry is the set of servers the manager can start; tests swap it.
var registry = []adapter{goplsAdapter{}, typescriptAdapter{}}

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
func (goplsAdapter) detect() (bool, string) {
	if which("gopls") != "" || which("go") != "" {
		return true, ""
	}
	return false, "Go toolchain not found on PATH"
}
func (goplsAdapter) resolve(projectPath, dataDir string, onProgress func(string)) (LaunchSpec, error) {
	_ = projectPath
	_ = dataDir
	bin := which("gopls")
	if bin == "" {
		goBin := which("go")
		if goBin == "" {
			return LaunchSpec{}, fmt.Errorf("Go toolchain not found on PATH")
		}
		onProgress("Installing gopls…")
		cmd := exec.Command(goBin, "install", "golang.org/x/tools/gopls@latest")
		out, err := cmd.CombinedOutput()
		if err != nil {
			return LaunchSpec{}, fmt.Errorf("go install gopls failed: %s", trimErr(out))
		}
		bin = which("gopls")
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

type typescriptAdapter struct{}

func (typescriptAdapter) id() string { return "typescript" }
func (typescriptAdapter) languages() []string {
	return []string{"typescript", "typescriptreact", "javascript", "javascriptreact"}
}
func (typescriptAdapter) detect() (bool, string) {
	if which("typescript-language-server") != "" || which("npm") != "" {
		return true, ""
	}
	return false, "npm not found on PATH"
}
func (typescriptAdapter) resolve(projectPath, dataDir string, onProgress func(string)) (LaunchSpec, error) {
	_ = projectPath
	bin := which("typescript-language-server")
	if bin == "" {
		npm := which("npm")
		if npm == "" {
			return LaunchSpec{}, fmt.Errorf("npm not found on PATH")
		}
		dir := filepath.Join(dataDir, "typescript")
		bin = filepath.Join(dir, "node_modules", ".bin", "typescript-language-server")
		if !fileExists(bin) {
			onProgress("Installing typescript-language-server…")
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return LaunchSpec{}, err
			}
			pkg := `{"name":"qterm-lsp-ts","private":true}`
			if err := os.WriteFile(filepath.Join(dir, "package.json"), []byte(pkg), 0o644); err != nil {
				return LaunchSpec{}, err
			}
			cmd := exec.Command(npm, "install", "--prefix", dir, "typescript-language-server", "typescript")
			out, err := cmd.CombinedOutput()
			if err != nil {
				return LaunchSpec{}, fmt.Errorf("npm install failed: %s", trimErr(out))
			}
		}
		if !fileExists(bin) {
			return LaunchSpec{}, fmt.Errorf("typescript-language-server install failed")
		}
	}
	return LaunchSpec{
		Command: bin,
		Args:    []string{"--stdio"},
	}, nil
}

func which(bin string) string {
	p, err := exec.LookPath(bin)
	if err != nil {
		return ""
	}
	return p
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

func trimErr(out []byte) string {
	s := strings.TrimSpace(string(out))
	if len(s) > 300 {
		return s[:300]
	}
	return s
}

func LanguageIDForPath(path string) string {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".ts":
		return "typescript"
	case ".tsx":
		return "typescriptreact"
	case ".js", ".mjs", ".cjs":
		return "javascript"
	case ".jsx":
		return "javascriptreact"
	case ".go":
		return "go"
	default:
		return ""
	}
}
