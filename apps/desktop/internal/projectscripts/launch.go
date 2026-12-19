package projectscripts

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Run configurations from .vscode/launch.json. Services are rarely runnable
// as a bare `go run ./...` or `mvn spring-boot:run`: the entry point,
// profile, config folder and env live in the launch configuration the team
// already keeps for its editor. Only what a terminal can honour is read:
// launch (not attach) requests, and program / args / env / envFile / cwd.

type launchConfig struct {
	name string
	raw  map[string]interface{}
	// unresolved: a ${…} the runner can't fill (${file}, ${input:…}) remains.
	unresolved bool
}

func (c launchConfig) str(key string) string {
	s, _ := c.raw[key].(string)
	return s
}

// stripJSONC removes // and /* */ comments and trailing commas, leaving
// strings alone.
func stripJSONC(text string) string {
	var b strings.Builder
	b.Grow(len(text))
	inString := false
	for i := 0; i < len(text); i++ {
		ch := text[i]
		if inString {
			b.WriteByte(ch)
			if ch == '\\' && i+1 < len(text) {
				i++
				b.WriteByte(text[i])
				continue
			}
			if ch == '"' {
				inString = false
			}
			continue
		}
		if ch == '"' {
			inString = true
			b.WriteByte(ch)
			continue
		}
		if ch == '/' && i+1 < len(text) && text[i+1] == '/' {
			for i < len(text) && text[i] != '\n' {
				i++
			}
			if i < len(text) {
				b.WriteByte('\n')
			}
			continue
		}
		if ch == '/' && i+1 < len(text) && text[i+1] == '*' {
			i += 2
			for i+1 < len(text) && !(text[i] == '*' && text[i+1] == '/') {
				i++
			}
			i++
			continue
		}
		b.WriteByte(ch)
	}
	return trailingComma.ReplaceAllString(b.String(), "$1")
}

var (
	trailingComma = regexp.MustCompile(`,(\s*[}\]])`)
	anyVariable   = regexp.MustCompile(`\$\{[^}]+\}`)
)

func substitute(value, dir string) string {
	home, _ := os.UserHomeDir()
	if home == "" {
		home = "~"
	}
	r := strings.NewReplacer(
		"${workspaceFolder}", dir,
		"${workspaceRoot}", dir,
		"${workspaceFolderBasename}", filepath.Base(dir),
		"${pathSeparator}", "/",
		"${/}", "/",
		"${userHome}", home,
	)
	return r.Replace(value)
}

// substituteDeep resolves the variables that mean something outside an
// editor, and reports whether any other ${…} is left.
func substituteDeep(v interface{}, dir string) (interface{}, bool) {
	switch t := v.(type) {
	case string:
		s := substitute(t, dir)
		return s, anyVariable.MatchString(s)
	case []interface{}:
		out := make([]interface{}, len(t))
		left := false
		for i, e := range t {
			var u bool
			out[i], u = substituteDeep(e, dir)
			left = left || u
		}
		return out, left
	case map[string]interface{}:
		out := make(map[string]interface{}, len(t))
		left := false
		for k, e := range t {
			var u bool
			out[k], u = substituteDeep(e, dir)
			left = left || u
		}
		return out, left
	}
	return v, false
}

// readLaunchConfigs returns the launch configurations of debugger type typ,
// in file order. A missing or malformed file is just none.
func readLaunchConfigs(dir, typ string) []launchConfig {
	text := readText(filepath.Join(dir, ".vscode", "launch.json"))
	if text == "" {
		return nil
	}
	var file struct {
		Configurations []map[string]interface{} `json:"configurations"`
	}
	if json.Unmarshal([]byte(stripJSONC(text)), &file) != nil {
		return nil
	}
	var out []launchConfig
	seen := map[string]bool{}
	for _, raw := range file.Configurations {
		name, _ := raw["name"].(string)
		name = strings.TrimSpace(name)
		if name == "" || seen[name] {
			continue
		}
		if t, _ := raw["type"].(string); t != typ {
			continue
		}
		// request defaults to launch; attach targets a process we didn't start.
		if req, ok := raw["request"]; ok && req != "launch" {
			continue
		}
		seen[name] = true
		resolved, unresolved := substituteDeep(raw, dir)
		out = append(out, launchConfig{name: name, raw: resolved.(map[string]interface{}), unresolved: unresolved})
	}
	return out
}

var safeWord = regexp.MustCompile(`^[A-Za-z0-9_@%+=:,./-]+$`)

// shq is POSIX single-quoting: safe for any content, expands nothing.
func shq(v string) string {
	if v != "" && safeWord.MatchString(v) {
		return v
	}
	return "'" + strings.ReplaceAll(v, "'", `'\''`) + "'"
}

// asList reads a string or array field (args and vmArgs come either way).
func asList(v interface{}) []string {
	switch t := v.(type) {
	case []interface{}:
		var out []string
		for _, e := range t {
			if s, ok := e.(string); ok {
				out = append(out, s)
			}
		}
		return out
	case string:
		if s := strings.TrimSpace(t); s != "" {
			return []string{s}
		}
	}
	return nil
}

// displayPath spells a path inside the project relative to it (./cmd/api).
func displayPath(dir, target string) string {
	if !filepath.IsAbs(target) {
		return target
	}
	rel, err := filepath.Rel(dir, target)
	if err != nil || strings.HasPrefix(rel, "..") {
		return target
	}
	if rel == "." {
		return "."
	}
	return "./" + rel
}

var envName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

type launchEnv struct {
	// assignments are KEY=value pairs, already shell-quoted.
	assignments []string
	envFiles    []string
	cwd         string
	// before runs first, under the same environment, and must succeed.
	before []string
}

func envAssignment(name, value string) string { return name + "=" + shq(value) }

// env reads the configuration's env / envFile / cwd.
func (c launchConfig) env(dir string) launchEnv {
	var e launchEnv
	if m, ok := c.raw["env"].(map[string]interface{}); ok {
		keys := make([]string, 0, len(m))
		for k := range m {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			if !envName.MatchString(k) {
				continue
			}
			switch v := m[k].(type) {
			case string:
				e.assignments = append(e.assignments, envAssignment(k, v))
			case float64, bool:
				e.assignments = append(e.assignments, envAssignment(k, fmt.Sprint(v)))
			}
		}
	}
	e.envFiles = asList(c.raw["envFile"])
	if cwd := strings.TrimSpace(c.str("cwd")); cwd != "" && filepath.Clean(cwd) != filepath.Clean(dir) {
		e.cwd = cwd
	}
	return e
}

// wrapCommand puts a quoted command line in its environment: `env` for
// plain variables, one `sh -c` when a file is sourced, the folder changed
// or another command run first. An env file is sourced, not read here, so
// its secrets never reach the terminal's scrollback; a missing one is
// skipped (usually an untracked local file a fresh clone doesn't have).
func wrapCommand(command string, e launchEnv) string {
	if len(e.envFiles) == 0 && e.cwd == "" && len(e.before) == 0 {
		if len(e.assignments) == 0 {
			return command
		}
		return "env " + strings.Join(e.assignments, " ") + " " + command
	}
	var steps []string
	if e.cwd != "" {
		steps = append(steps, "cd "+shq(e.cwd)+" || exit 1")
	}
	for _, f := range e.envFiles {
		// `.` needs a path with a slash, or it searches PATH.
		path := f
		if !strings.Contains(path, "/") {
			path = "./" + path
		}
		steps = append(steps, "if [ -f "+shq(path)+" ]; then set -a; . "+shq(path)+"; set +a; fi")
	}
	// Exported, so the commands run first see them too; after the env
	// files, so explicit values win.
	if len(e.assignments) > 0 {
		steps = append(steps, "export "+strings.Join(e.assignments, " "))
	}
	for _, b := range e.before {
		steps = append(steps, b+" || exit 1")
	}
	steps = append(steps, "exec "+command)
	return "sh -c " + shq(strings.Join(steps, "; "))
}
