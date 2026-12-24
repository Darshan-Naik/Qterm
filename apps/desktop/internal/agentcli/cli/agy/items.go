package agy

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"qterm/internal/agentcli/core"
)

// Antigravity's own customization layout: global skills and MCP servers
// under ~/.gemini/config, a project's skills under .agents/ (or .agent/,
// _agents/, _agent/), built-in skills shipped with the CLI, and plugins that
// bundle skills and MCP servers (listed as read-only parts of the plugin).

var projectSkillDirs = []string{".agents", ".agent", "_agents", "_agent"}

// projectSkillPrefix marks a project skill's id, followed by its folder.
const projectSkillPrefix = "project:"

func globalSkillsDir() string { return filepath.Join(geminiConfigDir(), "skills") }

func builtinSkillsDir() string {
	return filepath.Join(core.UserHomeDir(), ".gemini", "antigravity-cli", "builtin", "skills")
}

func globalMCPConfig() string { return filepath.Join(geminiConfigDir(), "mcp_config.json") }

// flagLike guards names passed to agy: it reads a leading dash as a flag.
func flagLike(name string) bool {
	name = strings.TrimSpace(name)
	return name == "" || strings.HasPrefix(name, "-")
}

func listGlobalSkills() []core.ToolItem {
	return core.ReadSkillsDir(globalSkillsDir(), core.SkillOptions{Scope: "user"})
}

func listProjectSkills(projectPath string) []core.ToolItem {
	projectPath = strings.TrimSpace(projectPath)
	if projectPath == "" {
		return nil
	}
	var out []core.ToolItem
	for _, dir := range projectSkillDirs {
		for _, it := range core.ReadSkillsDir(filepath.Join(projectPath, dir, "skills"), core.SkillOptions{Scope: "project"}) {
			it.ID = projectSkillPrefix + it.Source
			out = append(out, it)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// listBuiltinSkills lists the CLI's own skills, read-only. Several built-in
// folders can share one skill name; the agent loads it once.
func listBuiltinSkills() []core.ToolItem {
	items := core.ReadSkillsDir(builtinSkillsDir(), core.SkillOptions{ManagedBy: "Antigravity"})
	seen := map[string]bool{}
	out := items[:0]
	for _, it := range items {
		if seen[it.Name] {
			continue
		}
		seen[it.Name] = true
		it.ID = "builtin:" + it.ID
		out = append(out, it)
	}
	return out
}

// deleteUserSkill moves a global skill folder to the Trash. Built-in and
// plugin skills can't be deleted one by one; project skills are removed by
// path from the project's own files.
func deleteUserSkill(id string) error {
	id = strings.TrimSpace(id)
	if dir, ok := strings.CutPrefix(id, projectSkillPrefix); ok {
		return deleteProjectSkill(dir)
	}
	if id == "" || strings.ContainsAny(id, `/\`) || id == "." || id == ".." || strings.HasPrefix(id, "builtin:") {
		return fmt.Errorf("agy: built-in and plugin skills can't be deleted one by one")
	}
	if err := core.GuardQtermSystem(id); err != nil {
		return err
	}
	dir := filepath.Join(globalSkillsDir(), id)
	if st, err := os.Stat(filepath.Join(dir, "SKILL.md")); err != nil || st.IsDir() {
		return fmt.Errorf("agy: skill not found")
	}
	return core.MoveToTrash(dir)
}

// deleteProjectSkill trashes a skill folder only when it sits directly in a
// project's <.agents|.agent|_agents|_agent>/skills directory.
func deleteProjectSkill(dir string) error {
	dir = filepath.Clean(dir)
	parent := filepath.Dir(dir)
	owner := filepath.Base(filepath.Dir(parent))
	valid := filepath.IsAbs(dir) && filepath.Base(parent) == "skills"
	if valid {
		valid = false
		for _, d := range projectSkillDirs {
			if owner == d {
				valid = true
				break
			}
		}
	}
	if !valid {
		return fmt.Errorf("agy: not a project skill")
	}
	if st, err := os.Stat(filepath.Join(dir, "SKILL.md")); err != nil || st.IsDir() {
		return fmt.Errorf("agy: skill not found")
	}
	return core.MoveToTrash(dir)
}
