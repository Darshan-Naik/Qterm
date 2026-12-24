package lsp

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"

	"qterm/internal/shellenv"
)

// projectTypescript is the TypeScript a project builds with.
type projectTypescript struct {
	dir   string // the package's own folder (symlinks resolved)
	major int
}

// resolveNodePackage finds pkg the way Node's require would from a file in
// fromDir: fromDir/node_modules/pkg, then each parent's node_modules, so a
// package installed at a monorepo's root counts. Returns the package folder
// with symlinks resolved (pnpm's store), or "".
func resolveNodePackage(fromDir, pkg string) string {
	dir := filepath.Clean(fromDir)
	for {
		if filepath.Base(dir) != "node_modules" {
			candidate := filepath.Join(dir, "node_modules", pkg)
			if fileExists(filepath.Join(candidate, "package.json")) {
				if real, err := filepath.EvalSymlinks(candidate); err == nil {
					return real
				}
				return candidate
			}
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}

// workspaceDirs are where a monorepo keeps its packages. Its root often has no
// TypeScript of its own, only the packages do.
var workspaceDirs = []string{"apps", "packages"}

// findProjectTypescript is the TypeScript the project builds with: resolved
// from its root, else from the first of its workspace packages that has one.
func findProjectTypescript(projectPath string) *projectTypescript {
	if ts := typescriptFrom(projectPath); ts != nil {
		return ts
	}
	for _, container := range workspaceDirs {
		entries, err := os.ReadDir(filepath.Join(projectPath, container))
		if err != nil {
			continue
		}
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			if ts := typescriptFrom(filepath.Join(projectPath, container, e.Name())); ts != nil {
				return ts
			}
		}
	}
	return nil
}

func typescriptFrom(dir string) *projectTypescript {
	return readTypescript(resolveNodePackage(dir, "typescript"))
}

// typescriptIn is the one installed in dir itself, not in a folder above it.
func typescriptIn(dir string) *projectTypescript {
	pkgDir := filepath.Join(dir, "node_modules", "typescript")
	if !fileExists(filepath.Join(pkgDir, "package.json")) {
		return nil
	}
	return readTypescript(pkgDir)
}

func readTypescript(pkgDir string) *projectTypescript {
	if pkgDir == "" {
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(pkgDir, "package.json"))
	if err != nil {
		return nil
	}
	var pkg struct {
		Version string `json:"version"`
	}
	if json.Unmarshal(raw, &pkg) != nil {
		return nil
	}
	majorText, _, _ := strings.Cut(pkg.Version, ".")
	major, err := strconv.Atoi(majorText)
	if err != nil {
		return nil
	}
	return &projectTypescript{dir: pkgDir, major: major}
}

// nodePlatformArch is the suffix Node packages use for this machine
// ("darwin-arm64", "darwin-x64").
func nodePlatformArch() string {
	arch := runtime.GOARCH
	switch arch {
	case "amd64":
		arch = "x64"
	case "386":
		arch = "ia32"
	}
	platform := runtime.GOOS
	if platform == "windows" {
		platform = "win32"
	}
	return platform + "-" + arch
}

// nativeTsc finds TypeScript 7's native binary, which ships in a per-platform
// package resolved from TypeScript's own folder.
func nativeTsc(ts *projectTypescript) string {
	pkgDir := resolveNodePackage(ts.dir, "@typescript/typescript-"+nodePlatformArch())
	if pkgDir == "" {
		return ""
	}
	name := "tsc"
	if runtime.GOOS == "windows" {
		name = "tsc.exe"
	}
	exe := filepath.Join(pkgDir, "lib", name)
	if fileExists(exe) {
		return exe
	}
	return ""
}

// typescriptAdapter runs whatever TypeScript the project uses: 7 runs its own
// native server; 6 and older run typescript-language-server pinned to the
// project's tsserver; a project without TypeScript gets the app's copy of 7.
type typescriptAdapter struct{}

func (typescriptAdapter) id() string { return "typescript" }
func (typescriptAdapter) languages() []string {
	return []string{"typescript", "typescriptreact", "javascript", "javascriptreact"}
}
func (typescriptAdapter) detect(projectPath string) (bool, string) {
	if installedTsServer(projectPath) != "" || whichIn("npm", projectPath) != "" {
		return true, ""
	}
	// TypeScript 7 brings its own server, so needs neither.
	if ts := findProjectTypescript(projectPath); ts != nil && ts.major >= 7 && nativeTsc(ts) != "" {
		return true, ""
	}
	return false, "npm not found on PATH"
}

const tsServerName = "typescript-language-server"

// installedTsServer is the user's typescript-language-server: on the
// project's PATH, else among its own dependencies.
func installedTsServer(projectPath string) string {
	if bin := whichIn(tsServerName, projectPath); bin != "" {
		return bin
	}
	if local := filepath.Join(projectPath, "node_modules", ".bin", tsServerName); fileExists(local) {
		return local
	}
	return ""
}

const publicNpmRegistry = "https://registry.npmjs.org/"

// tsInstallMu keeps two projects from installing the shared copy at once.
var tsInstallMu sync.Mutex

// The app's own copies, installed on first use and pinned so an upstream
// release can't break them.
const (
	tsServerPin   = tsServerName + "@6.1.0"
	typescriptPin = "typescript@7.1.2"
)

// ensureNodePackage installs a pinned package into a folder of its own under
// the shared one and returns the folder. ready says whether it is there.
func ensureNodePackage(ctx resolveContext, name, pin string, ready func(dir string) bool) (string, error) {
	tsInstallMu.Lock()
	defer tsInstallMu.Unlock()
	dir := filepath.Join(ctx.sharedDir, name)
	if ready(dir) {
		return dir, nil
	}
	npm := whichIn("npm", ctx.projectPath)
	if npm == "" {
		return "", fmt.Errorf("npm not found on PATH")
	}
	ctx.onProgress("Installing " + pin + "…")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	if err := os.WriteFile(filepath.Join(dir, "package.json"), []byte(`{"name":"qterm-lsp","private":true}`), 0o644); err != nil {
		return "", err
	}
	install := func(extraEnv []string, extraArgs ...string) ([]byte, error) {
		cmd := exec.Command(npm, append([]string{"install", "--prefix", dir, pin}, extraArgs...)...)
		cmd.Env = append(shellenv.Env(ctx.projectPath), extraEnv...)
		return cmd.CombinedOutput()
	}
	// These are public packages. A private registry in the user's npm config
	// can refuse them outside its own projects, so go to the public one first
	// and fall back to their config (a network with only a mirror needs it).
	out, err := install([]string{"NPM_CONFIG_USERCONFIG=" + os.DevNull}, "--registry", publicNpmRegistry)
	if err != nil {
		out, err = install(nil)
	}
	if err != nil {
		return "", fmt.Errorf("npm install failed: %s", trimErr(out))
	}
	if !ready(dir) {
		return "", fmt.Errorf("%s install failed", pin)
	}
	return dir, nil
}

// appTypescript is the TypeScript for a project that has none.
func appTypescript(ctx resolveContext) (*projectTypescript, error) {
	dir, err := ensureNodePackage(ctx, "typescript-7", typescriptPin, func(dir string) bool {
		ts := typescriptIn(dir)
		return ts != nil && nativeTsc(ts) != ""
	})
	if err != nil {
		return nil, err
	}
	return typescriptIn(dir), nil
}

// tsServerFor is the server for TypeScript 6 and older: the user's own, else
// the app's copy.
func tsServerFor(ctx resolveContext) (string, error) {
	if bin := installedTsServer(ctx.projectPath); bin != "" {
		return bin, nil
	}
	at := func(dir string) string { return filepath.Join(dir, "node_modules", ".bin", tsServerName) }
	dir, err := ensureNodePackage(ctx, "typescript", tsServerPin, func(dir string) bool { return fileExists(at(dir)) })
	if err != nil {
		return "", err
	}
	return at(dir), nil
}

func (typescriptAdapter) resolve(ctx resolveContext) (LaunchSpec, error) {
	ts := findProjectTypescript(ctx.projectPath)
	if ts == nil {
		var err error
		if ts, err = appTypescript(ctx); err != nil {
			return LaunchSpec{}, err
		}
	}
	if ts.major >= 7 {
		tsc := nativeTsc(ts)
		if tsc == "" {
			return LaunchSpec{}, fmt.Errorf("TypeScript %d's binary for this platform is missing; reinstall dependencies", ts.major)
		}
		return LaunchSpec{Command: tsc, Args: []string{"--lsp", "--stdio"}}, nil
	}
	bin, err := tsServerFor(ctx)
	if err != nil {
		return LaunchSpec{}, err
	}
	spec := LaunchSpec{Command: bin, Args: []string{"--stdio"}}
	// Pin tsserver to the project's own TypeScript so module resolution and
	// the TS version match the real build.
	if tsserver := filepath.Join(ts.dir, "lib", "tsserver.js"); fileExists(tsserver) {
		spec.Init = map[string]interface{}{"tsserver": map[string]interface{}{"path": tsserver}}
	}
	return spec, nil
}
