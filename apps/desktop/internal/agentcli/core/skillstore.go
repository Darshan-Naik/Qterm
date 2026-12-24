package core

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Project skill folders every agent looks in, beside its own.
var sharedProjectSkillDirs = []string{".agents/skills", ".agent/skills"}

// projectSkillPrefix marks a project skill's id, followed by its folder.
const projectSkillPrefix = "project:"

// SkillStore is where an agent keeps its skills: folders of its own under
// the user's home, and folders inside each project.
type SkillStore struct {
	GlobalDirs  []string // may start with ~/
	ProjectDirs []string // relative to the project
}

// List returns the global skills, each folder once.
func (s SkillStore) List() []ToolItem {
	var out []ToolItem
	seen := map[string]bool{}
	for _, dir := range s.GlobalDirs {
		for _, it := range ReadSkillsDir(ExpandHome(dir), SkillOptions{Scope: MCPScopeUser}) {
			if seen[it.ID] {
				continue
			}
			seen[it.ID] = true
			out = append(out, it)
		}
	}
	return out
}

func (s SkillStore) projectDirs() []string {
	dirs := append([]string(nil), s.ProjectDirs...)
	for _, d := range sharedProjectSkillDirs {
		if !slices.Contains(dirs, d) {
			dirs = append(dirs, d)
		}
	}
	return dirs
}

// ListProject returns a project's own skills.
func (s SkillStore) ListProject(projectPath string) []ToolItem {
	if strings.TrimSpace(projectPath) == "" {
		return nil
	}
	var out []ToolItem
	seen := map[string]bool{}
	for _, dir := range s.projectDirs() {
		for _, it := range ReadSkillsDir(filepath.Join(projectPath, dir), SkillOptions{Scope: MCPScopeProject}) {
			if real, err := filepath.EvalSymlinks(it.Source); err == nil {
				if seen[real] {
					continue
				}
				seen[real] = true
			}
			it.ID = projectSkillPrefix + it.Source
			out = append(out, it)
		}
	}
	return out
}

// Delete moves a skill's folder to the Trash. Only folders sitting directly
// in one of the store's own directories can be deleted.
func (s SkillStore) Delete(id string) error {
	if err := GuardQtermSystem(id); err != nil {
		return err
	}
	if dir, ok := strings.CutPrefix(id, projectSkillPrefix); ok {
		dir = filepath.Clean(dir)
		parent := filepath.ToSlash(filepath.Dir(dir))
		for _, d := range s.projectDirs() {
			if filepath.IsAbs(dir) && strings.HasSuffix(parent, "/"+d) {
				return trashSkill(dir)
			}
		}
		return fmt.Errorf("That isn’t one of the project’s skills.")
	}
	if id == "" || id == "." || id == ".." || strings.ContainsAny(id, `/\`) {
		return fmt.Errorf("Skill not found.")
	}
	for _, d := range s.GlobalDirs {
		dir := filepath.Join(ExpandHome(d), id)
		if isSkillDir(dir) {
			return trashSkill(dir)
		}
	}
	return fmt.Errorf("Skill not found.")
}

func isSkillDir(dir string) bool {
	st, err := os.Stat(filepath.Join(dir, "SKILL.md"))
	return err == nil && !st.IsDir()
}

func trashSkill(dir string) error {
	if !isSkillDir(dir) {
		return fmt.Errorf("Skill not found.")
	}
	return MoveToTrash(dir)
}

// MoveToTrash puts a file or folder in the user's Trash, under a new name
// when one like it is already there.
func MoveToTrash(path string) error {
	trash := filepath.Join(UserHomeDir(), ".Trash")
	if err := os.MkdirAll(trash, 0o755); err != nil {
		return err
	}
	dest := filepath.Join(trash, filepath.Base(path))
	if _, err := os.Lstat(dest); err == nil {
		dest = fmt.Sprintf("%s %d", dest, time.Now().UnixNano())
	}
	return os.Rename(path, dest)
}
