package catalog

import (
	"os"
	"path/filepath"
	"regexp"

	"qterm/internal/agentcli/core"
)

// OpenCode, and the agents built from it, allow everything unless told
// otherwise, and their modes are agents (build, plan), not permissions. So in
// every mode of the app's it is told to ask before edits and commands, and the
// app answers to suit the mode. The older of its two rule formats: both of its
// versions read that one.
const askFirstRules = `{"permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask"}}`

type opencodeFamily struct {
	// contentVar is the variable that holds config given inline. It is read last.
	contentVar string
	files      []string
	// Its folders under ~/.config and in a project.
	globalDir  string
	projectDir string
}

var opencodeAsks = askFirst(opencodeFamily{
	contentVar: "OPENCODE_CONFIG_CONTENT",
	files:      []string{"opencode.json", "opencode.jsonc"},
	globalDir:  "opencode",
	projectDir: ".opencode",
})

var permissionRules = regexp.MustCompile(`["']?permissions?["']?\s*:`)

func hasRules(file string) bool {
	if _, err := os.Stat(file); err != nil {
		return false
	}
	raw, err := os.ReadFile(file)
	// There but unreadable: take it that it says something.
	return err != nil || permissionRules.Match(raw)
}

// askFirst is the environment that makes it ask. Nothing where the user has
// rules of their own: read last, these would undo them, a deny included.
func askFirst(f opencodeFamily) func(cwd string) map[string]string {
	return func(cwd string) map[string]string {
		if os.Getenv(f.contentVar) != "" {
			return nil
		}
		home := core.UserHomeDir()
		config := filepath.Join(home, ".config", f.globalDir)
		// config.json is its own only in its own folder; in a project it is
		// anyone's.
		if hasRules(filepath.Join(config, "config.json")) {
			return nil
		}
		dirs := []string{config, filepath.Join(home, f.projectDir)}
		for dir := filepath.Clean(cwd); ; dir = filepath.Dir(dir) {
			dirs = append(dirs, dir, filepath.Join(dir, f.projectDir))
			if filepath.Dir(dir) == dir {
				break
			}
		}
		for _, dir := range dirs {
			for _, file := range f.files {
				if hasRules(filepath.Join(dir, file)) {
					return nil
				}
			}
		}
		return map[string]string{f.contentVar: askFirstRules}
	}
}
