package catalog

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"qterm/internal/agentcli/core"
)

// sharedProjectSkillDirs are read for every agent alongside its own.
var sharedProjectSkillDirs = []string{".agents/skills", ".agent/skills"}

var errNoItems = fmt.Errorf("this agent's tools aren't managed here")

func (a *adapter) ToolsCaps() core.ToolsCaps {
	it := a.spec.Items
	if it == nil {
		return core.ToolsCaps{}
	}
	caps := core.ToolsCaps{List: true, Uninstall: true}
	if len(it.GlobalSkillsDirs) > 0 || len(it.ProjectSkillsDirs) > 0 {
		caps.Kinds = append(caps.Kinds, core.ToolKindSkill)
	}
	if it.MCP != nil {
		caps.Kinds = append(caps.Kinds, core.ToolKindMCP)
	}
	return caps
}

func (a *adapter) ListTools() ([]core.ToolItem, error) {
	it := a.spec.Items
	if it == nil {
		return nil, nil
	}
	var out []core.ToolItem
	for _, dir := range it.GlobalSkillsDirs {
		out = append(out, core.ReadSkillsDir(dir, core.SkillOptions{Scope: "user"})...)
	}
	out = dedupeSkills(out)
	if it.MCP != nil {
		out = append(out, core.ReadMCPServersFile(it.MCP.GlobalFile, it.MCP.Shape, "user")...)
	}
	return out, nil
}

func (a *adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	it := a.spec.Items
	if it == nil || strings.TrimSpace(projectPath) == "" {
		return nil, nil
	}
	var out []core.ToolItem
	for _, dir := range a.projectSkillDirs(projectPath) {
		out = append(out, core.ReadSkillsDir(dir, core.SkillOptions{Scope: "project"})...)
	}
	out = dedupeSkills(out)
	if it.MCP != nil && it.MCP.ProjectFile != "" {
		file := filepath.Join(projectPath, it.MCP.ProjectFile)
		out = append(out, core.ReadMCPServersFile(file, it.MCP.Shape, "project")...)
	}
	return out, nil
}

func (a *adapter) projectSkillDirs(projectPath string) []string {
	seen := map[string]bool{}
	var out []string
	for _, rel := range append(append([]string{}, a.spec.Items.ProjectSkillsDirs...), sharedProjectSkillDirs...) {
		if seen[rel] {
			continue
		}
		seen[rel] = true
		out = append(out, filepath.Join(projectPath, rel))
	}
	return out
}

func dedupeSkills(items []core.ToolItem) []core.ToolItem {
	seen := map[string]bool{}
	out := items[:0]
	for _, it := range items {
		key := it.Source
		if key == "" {
			key = it.ID
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, it)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func (a *adapter) InstallTool(core.ToolKind, string) error { return errNoItems }

// UninstallTool removes a user skill folder or a global MCP server.
func (a *adapter) UninstallTool(kind core.ToolKind, id string) error {
	if err := core.GuardQtermSystem(id); err != nil {
		return err
	}
	it := a.spec.Items
	if it == nil {
		return errNoItems
	}
	id = strings.TrimSpace(id)
	if id == "" || strings.ContainsAny(id, `/\`) || id == "." || id == ".." {
		return fmt.Errorf("invalid name %q", id)
	}
	switch kind {
	case core.ToolKindSkill:
		for _, dir := range it.GlobalSkillsDirs {
			path := filepath.Join(dir, id)
			if _, err := os.Stat(filepath.Join(path, "SKILL.md")); err == nil {
				return os.RemoveAll(path)
			}
		}
		return fmt.Errorf("skill %q not found", id)
	case core.ToolKindMCP:
		if it.MCP == nil {
			return errNoItems
		}
		return core.RemoveMCPServerFile(it.MCP.GlobalFile, it.MCP.Shape, id)
	default:
		return errNoItems
	}
}

func (a *adapter) SetToolEnabled(core.ToolKind, string, bool) error { return errNoItems }
func (a *adapter) UpdateTool(core.ToolKind, string) error           { return errNoItems }

// MCPFile is the JSON file MCP servers for scope are kept in.
func (a *adapter) MCPFile(scope, projectPath string) (string, string, error) {
	it := a.spec.Items
	if it == nil || it.MCP == nil {
		return "", "", fmt.Errorf("MCP servers aren't supported for this agent")
	}
	if scope != "project" && scope != "local" {
		return it.MCP.GlobalFile, it.MCP.Shape, nil
	}
	if it.MCP.ProjectFile == "" {
		return "", "", fmt.Errorf("this agent only keeps MCP servers globally")
	}
	if strings.TrimSpace(projectPath) == "" {
		return "", "", fmt.Errorf("no project is open")
	}
	return filepath.Join(projectPath, it.MCP.ProjectFile), it.MCP.Shape, nil
}
