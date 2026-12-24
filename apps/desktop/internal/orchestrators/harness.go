package orchestrators

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// What the lead is told about the skills and docs it can draw on. The point
// is allocation: a lead that knows a skill or a docs folder exists can tell a
// hire to use it. It doesn't load any of it itself.

const harnessMaxListed = 40

var harnessDocFiles = map[string]bool{
	"CLAUDE.md": true, "AGENTS.md": true, "README.md": true,
	"CONTRIBUTING.md": true, "ARCHITECTURE.md": true,
}

var harnessDocDirs = map[string]bool{"docs": true, ".claude": true, ".cursor": true}

// HarnessSkills is the skill inventory the lead's agent has.
type HarnessSkills struct {
	Project []string
	Global  []string
	Plugins []string
}

// ListDocs is a shallow scan of a repo for files worth naming to a lead:
// top-level docs, and the markdown one level into the docs folders.
func ListDocs(root string) []string {
	if strings.TrimSpace(root) == "" {
		return nil
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil
	}
	var found []string
	for _, e := range entries {
		if len(found) >= harnessMaxListed {
			break
		}
		name := e.Name()
		if !e.IsDir() && harnessDocFiles[name] {
			found = append(found, name)
			continue
		}
		if e.IsDir() && harnessDocDirs[name] {
			found = append(found, name+"/")
			sub, err := os.ReadDir(filepath.Join(root, name))
			if err != nil {
				continue
			}
			for _, f := range sub {
				if len(found) >= harnessMaxListed {
					break
				}
				if !f.IsDir() && strings.HasSuffix(f.Name(), ".md") {
					found = append(found, name+"/"+f.Name())
				}
			}
		}
	}
	return found
}

// ListProjectSkills names the skill folders a repo ships for agents.
func ListProjectSkills(root string) []string {
	if strings.TrimSpace(root) == "" {
		return nil
	}
	seen := map[string]bool{}
	var out []string
	for _, dir := range []string{".claude/skills", ".agents/skills", ".codex/skills"} {
		entries, err := os.ReadDir(filepath.Join(root, dir))
		if err != nil {
			continue
		}
		for _, e := range entries {
			if e.IsDir() && !seen[e.Name()] {
				seen[e.Name()] = true
				out = append(out, e.Name())
			}
		}
	}
	sort.Strings(out)
	return out
}

func harnessLine(label string, values []string) string {
	if len(values) == 0 {
		return ""
	}
	shown := values
	extra := 0
	if len(shown) > harnessMaxListed {
		extra = len(shown) - harnessMaxListed
		shown = shown[:harnessMaxListed]
	}
	line := "- " + label + ": " + strings.Join(shown, ", ")
	if extra > 0 {
		line += ", and more"
	}
	return line
}

// Harness is the lead's "what this repository gives you" section, or "".
func Harness(skills HarnessSkills, docs []string) string {
	var lines []string
	for _, l := range []string{
		harnessLine("Skills in this repo", skills.Project),
		harnessLine("Your own skills", skills.Global),
		harnessLine("Skills from installed plugins", skills.Plugins),
		harnessLine("Documentation here", docs),
	} {
		if l != "" {
			lines = append(lines, l)
		}
	}
	if len(lines) == 0 {
		return ""
	}
	return "## What this repository gives you\n\nEvery member you hire launches with the same configuration you have: this repo's instructions and settings, your own skills, and any installed plugins. You don't need to pass any of it along, but take it into account when deciding who to hire and what to tell them.\n\n" + strings.Join(lines, "\n")
}
