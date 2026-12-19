package projectscripts

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"strings"
)

// Lock files that name a package manager, most specific first.
var lockFiles = []struct{ file, pm string }{
	{"pnpm-lock.yaml", "pnpm"},
	{"bun.lock", "bun"},
	{"bun.lockb", "bun"},
	{"yarn.lock", "yarn"},
	{"package-lock.json", "npm"},
}

// readNode: package.json scripts under the effective package manager. The
// package.json packageManager field wins, then the first lock file, else npm.
func readNode(dir, override string) *Scripts {
	raw := readText(filepath.Join(dir, "package.json"))
	if raw == "" {
		return nil
	}
	var pkg struct {
		Scripts        json.RawMessage `json:"scripts"`
		PackageManager string          `json:"packageManager"`
	}
	if json.Unmarshal([]byte(raw), &pkg) != nil {
		return nil
	}
	names := orderedScriptNames(pkg.Scripts)
	detected := ""
	if field, _, _ := strings.Cut(pkg.PackageManager, "@"); IsPackageManager(field) {
		detected = field
	}
	if detected == "" {
		for _, l := range lockFiles {
			if exists(filepath.Join(dir, l.file)) {
				detected = l.pm
				break
			}
		}
	}
	if detected == "" {
		detected = "npm"
	}
	pm := detected
	if IsPackageManager(override) {
		pm = override
	}
	scripts := make([]Script, 0, len(names))
	for _, name := range names {
		scripts = append(scripts, Script{Name: name, Command: scriptCommand(pm, name)})
	}
	return &Scripts{
		Kind:                   "nodejs",
		Badge:                  pm,
		Scripts:                scripts,
		Install:                &Action{Label: "Install (" + pm + ")", Command: pm + " install"},
		Clean:                  &Action{Label: "Clean node_modules", Command: `rm -rf node_modules && echo "node_modules removed"`},
		PackageManager:         pm,
		DetectedPackageManager: detected,
	}
}

var plainScriptName = regexp.MustCompile(`^[\w:.@/-]+$`)

func scriptCommand(pm, name string) string {
	quoted := name
	if !plainScriptName.MatchString(name) {
		quoted = shq(name)
	}
	return pm + " run " + quoted
}

// orderedScriptNames keeps package.json's own order, which a map loses.
func orderedScriptNames(raw json.RawMessage) []string {
	if len(raw) == 0 {
		return nil
	}
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	tok, err := dec.Token()
	if err != nil || tok != json.Delim('{') {
		return nil
	}
	var names []string
	for dec.More() {
		keyTok, err := dec.Token()
		if err != nil {
			return names
		}
		key, _ := keyTok.(string)
		var value interface{}
		if err := dec.Decode(&value); err != nil {
			return names
		}
		if s, ok := value.(string); ok && s != "" {
			names = append(names, key)
		}
	}
	return names
}
