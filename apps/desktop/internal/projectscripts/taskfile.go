package projectscripts

import (
	"path/filepath"
	"regexp"
	"strings"
)

var taskfileNames = []string{"Taskfile.yml", "Taskfile.yaml", "taskfile.yml", "taskfile.yaml"}

var taskName = regexp.MustCompile(`^["']?([a-zA-Z0-9_][a-zA-Z0-9_.:-]*?)["']?\s*:(?:\s|$)`)

// taskfileTargets lists the tasks of a Taskfile: the keys one level under
// `tasks:`. Only that shape is read, so a line scan is enough.
func taskfileTargets(dir string) []Script {
	for _, name := range taskfileNames {
		if text := readText(filepath.Join(dir, name)); text != "" {
			return parseTaskfile(text)
		}
	}
	return nil
}

func parseTaskfile(text string) []Script {
	var out []Script
	seen := map[string]bool{}
	inTasks, level := false, -1
	for _, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		indent := len(raw) - len(strings.TrimLeft(raw, " \t"))
		if indent == 0 {
			key, _, _ := strings.Cut(line, "#")
			inTasks, level = strings.TrimSpace(key) == "tasks:", -1
			continue
		}
		if !inTasks {
			continue
		}
		if level < 0 {
			level = indent
		}
		if indent != level {
			continue
		}
		if m := taskName.FindStringSubmatch(line); m != nil && !seen[m[1]] {
			seen[m[1]] = true
			out = append(out, Script{Name: m[1], Command: "task " + m[1]})
		}
	}
	return out
}
