// Package projectscripts reads what a project can run: its package.json
// scripts, Go toolchain tasks and Makefile targets, Maven or Gradle tasks, a
// Taskfile's tasks, and its .vscode/launch.json run configurations. Every command comes back
// ready to type into a terminal in the project's folder; the UI never builds
// or rewrites one.
package projectscripts

import (
	"os"
	"path/filepath"
)

// Script is one runnable task.
type Script struct {
	Name    string `json:"name"`
	Command string `json:"command"`
	// CustomID is set on one the user added, which can be edited or removed.
	CustomID string `json:"customId,omitempty"`
}

// Action is a maintenance command (install, clean) with its label.
type Action struct {
	Label   string `json:"label"`
	Command string `json:"command"`
}

// Runtime is the toolchain version a project's commands run under, when the
// project pins one (the JDK for Java). Informational: it is already baked
// into every command.
type Runtime struct {
	Label  string `json:"label"`
	Detail string `json:"detail,omitempty"`
	// Missing: the project asks for this version but none is installed.
	Missing bool `json:"missing,omitempty"`
}

// Scripts is everything a project can run.
type Scripts struct {
	// Kind is nodejs, go, java, make or task.
	Kind string `json:"kind"`
	// Badge is the short tag shown beside the menu title (pnpm, go, maven…).
	Badge   string   `json:"badge"`
	Runtime *Runtime `json:"runtime,omitempty"`
	Scripts []Script `json:"scripts"`
	Install *Action  `json:"install,omitempty"`
	Clean   *Action  `json:"clean,omitempty"`
	// PackageManager is the effective one (override applied) and
	// DetectedPackageManager what the project itself implies (nodejs only).
	PackageManager         string `json:"packageManager,omitempty"`
	DetectedPackageManager string `json:"detectedPackageManager,omitempty"`
}

// PackageManagers is the badge's cycle order.
var PackageManagers = []string{"npm", "pnpm", "yarn", "bun"}

// IsPackageManager reports whether pm is one the runner knows.
func IsPackageManager(pm string) bool {
	for _, p := range PackageManagers {
		if p == pm {
			return true
		}
	}
	return false
}

// Read returns what the project in dir can run, or nil when it holds no
// project the runner knows. pmOverride (nodejs) replaces the detected
// package manager when set.
func Read(dir, pmOverride string) *Scripts {
	if dir == "" {
		return nil
	}
	tasks := taskfileTargets(dir)
	if s := readToolchain(dir, pmOverride); s != nil {
		s.Scripts = merge(s.Scripts, tasks)
		return s
	}
	if len(tasks) > 0 {
		return &Scripts{Kind: "task", Badge: "task", Scripts: tasks}
	}
	return nil
}

// WithCustom puts the user's own scripts for the project first. One named like
// a script the project has stands in for it.
func WithCustom(s *Scripts, custom []Script) *Scripts {
	if len(custom) == 0 {
		return s
	}
	if s == nil {
		s = &Scripts{}
	}
	s.Scripts = merge(custom, s.Scripts)
	return s
}

func readToolchain(dir, pmOverride string) *Scripts {
	if s := readNode(dir, pmOverride); s != nil {
		return s
	}
	if s := readGo(dir); s != nil {
		return s
	}
	if s := readJava(dir); s != nil {
		return s
	}
	if targets := makefileTargets(dir); len(targets) > 0 {
		return &Scripts{Kind: "make", Badge: "make", Scripts: targets}
	}
	return nil
}

// SkipDirs are the build-output folders, for the kind of project in dir,
// that file indexing should skip.
func SkipDirs(dir string) []string {
	switch {
	case exists(filepath.Join(dir, "package.json")):
		return []string{"node_modules"}
	case exists(filepath.Join(dir, "go.mod")):
		return []string{"vendor", "bin"}
	case hasMaven(dir) || hasGradle(dir):
		return []string{"target", "build", ".gradle"}
	}
	return nil
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func readText(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return string(b)
}

// merge keeps the first task of each name, in order.
func merge(lists ...[]Script) []Script {
	seen := map[string]bool{}
	var out []Script
	for _, list := range lists {
		for _, s := range list {
			if seen[s.Name] {
				continue
			}
			seen[s.Name] = true
			out = append(out, s)
		}
	}
	return out
}
