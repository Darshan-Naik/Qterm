package projectscripts

import (
	"path/filepath"
	"regexp"
	"strings"
)

var goStandard = []Script{
	{Name: "run", Command: "go run ./..."},
	{Name: "build", Command: "go build ./..."},
	{Name: "test", Command: "go test ./..."},
	{Name: "vet", Command: "go vet ./..."},
}

// readGo: a module's launch configurations, then its Makefile targets, then
// the standard toolchain tasks; the more specific source wins a name.
func readGo(dir string) *Scripts {
	if !exists(filepath.Join(dir, "go.mod")) {
		return nil
	}
	return &Scripts{
		Kind:    "go",
		Badge:   "go",
		Scripts: merge(goLaunchScripts(dir), makefileTargets(dir), goStandard),
		Install: &Action{Label: "go mod download", Command: "go mod download"},
		Clean:   &Action{Label: "go clean", Command: "go clean ./..."},
	}
}

var makeTarget = regexp.MustCompile(`^([a-zA-Z][a-zA-Z0-9_.-]*)\s*:`)

// makefileTargets: plain `target:` rules, skipping pattern rules, special
// targets and `:=` assignments.
func makefileTargets(dir string) []Script {
	text := readText(filepath.Join(dir, "Makefile"))
	if text == "" {
		return nil
	}
	var out []Script
	seen := map[string]bool{}
	for _, line := range strings.Split(text, "\n") {
		m := makeTarget.FindStringSubmatchIndex(line)
		if m == nil {
			continue
		}
		if m[1] < len(line) && line[m[1]] == '=' {
			continue
		}
		name := line[m[2]:m[3]]
		if strings.Contains(name, "%") || seen[name] {
			continue
		}
		seen[name] = true
		out = append(out, Script{Name: name, Command: "make " + name})
	}
	return out
}

// goLaunchScripts turns `go` launch configurations into run targets. A
// string args / buildFlags is a command-line fragment already; an array is
// quoted element by element.
func goLaunchScripts(dir string) []Script {
	var out []Script
	for _, cfg := range readLaunchConfigs(dir, "go") {
		if cfg.unresolved {
			continue
		}
		// exec / core / remote debug an existing binary or process.
		mode := cfg.str("mode")
		if mode == "" {
			mode = "auto"
		}
		if mode != "auto" && mode != "debug" && mode != "test" {
			continue
		}
		program := "."
		if p := strings.TrimSpace(cfg.str("program")); p != "" {
			program = displayPath(dir, p)
		}
		verb := "run"
		if mode == "test" {
			verb = "test"
		}
		parts := []string{"go", verb}
		parts = append(parts, flagList(cfg.raw["buildFlags"])...)
		parts = append(parts, shq(program))
		parts = append(parts, flagList(cfg.raw["args"])...)
		out = append(out, Script{Name: cfg.name, Command: wrapCommand(strings.Join(parts, " "), cfg.env(dir))})
	}
	return out
}

func flagList(v interface{}) []string {
	if arr, ok := v.([]interface{}); ok {
		var out []string
		for _, s := range asList(arr) {
			out = append(out, shq(s))
		}
		return out
	}
	return asList(v)
}
