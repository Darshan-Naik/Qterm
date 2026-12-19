package core

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

var (
	blockScalarRE = regexp.MustCompile(`^[>|][+-]?$`)
	nestedKeyRE   = regexp.MustCompile(`^\s+([\w-]+):\s*(.*)$`)
)

// ParseFrontmatter reads a SKILL.md header's top-level `key: value` pairs. A
// value may be a YAML block (`>-`, `|`) or run on over indented lines, as
// long descriptions often do; either way it is joined into one line. A
// nested `child: value` under a key with no value of its own is kept as
// `key.child` too (`metadata.version`).
func ParseFrontmatter(md string) map[string]string {
	md = strings.ReplaceAll(md, "\r\n", "\n")
	out := map[string]string{}
	if !strings.HasPrefix(md, "---\n") {
		return out
	}
	rest := md[len("---\n"):]
	end := strings.Index(rest, "\n---")
	if end < 0 {
		return out
	}
	key := ""
	var parts []string
	nested := false
	flush := func() {
		if key != "" {
			out[key] = unquoteYAML(strings.Join(parts, " "))
		}
	}
	for _, line := range strings.Split(rest[:end], "\n") {
		indented := line != "" && (line[0] == ' ' || line[0] == '\t')
		if key != "" && (indented || strings.TrimSpace(line) == "") {
			t := strings.TrimSpace(line)
			if t == "" {
				continue
			}
			parts = append(parts, t)
			if nested {
				if m := nestedKeyRE.FindStringSubmatch(line); m != nil && m[2] != "" {
					out[key+"."+m[1]] = unquoteYAML(m[2])
				}
			}
			continue
		}
		before, after, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		flush()
		key = strings.TrimSpace(before)
		value := strings.TrimSpace(after)
		nested = value == ""
		if blockScalarRE.MatchString(value) || value == "" {
			parts = nil
		} else {
			parts = []string{value}
		}
	}
	flush()
	return out
}

func unquoteYAML(v string) string {
	v = strings.TrimSpace(v)
	if len(v) >= 2 && (v[0] == '"' || v[0] == '\'') && v[len(v)-1] == v[0] {
		return v[1 : len(v)-1]
	}
	return v
}

// SkillOptions tune ReadSkillsDir.
type SkillOptions struct {
	Scope     string // "user" | "project" | ""
	ManagedBy string // read-only owner label (plugin name, "Built-in")
	Enabled   *bool  // nil = enabled
	Version   string // default version when the skill has none
}

// ReadSkillsDir lists `<dir>/<name>/SKILL.md` skills as tool items.
func ReadSkillsDir(dir string, opts SkillOptions) []ToolItem {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	enabled := opts.Enabled == nil || *opts.Enabled
	out := make([]ToolItem, 0, len(entries))
	for _, e := range entries {
		name := e.Name()
		if strings.HasPrefix(name, ".") || strings.HasPrefix(name, "_") {
			continue
		}
		skillDir := filepath.Join(dir, name)
		if st, err := os.Stat(skillDir); err != nil || !st.IsDir() {
			continue
		}
		b, err := os.ReadFile(filepath.Join(skillDir, "SKILL.md"))
		if err != nil {
			continue
		}
		fm := ParseFrontmatter(string(b))
		display := fm["name"]
		if display == "" {
			display = name
		}
		version := fm["version"]
		if version == "" {
			version = fm["metadata.version"]
		}
		if version == "" {
			version = opts.Version
		}
		out = append(out, ToolItem{
			ID: name, Name: display, Kind: ToolKindSkill,
			Description: Clip(fm["description"], 200),
			Version:     version, Source: skillDir, Enabled: enabled,
			Scope: opts.Scope, ManagedBy: opts.ManagedBy,
			System: IsQtermToolID(name),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}
