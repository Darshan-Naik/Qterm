package core

import (
	"os"
	"path/filepath"
)

// FillToolPaths says where each tool is on disk, for revealing it. Source is
// often a marketplace's name or a repository instead, so only what is really
// there counts.
func FillToolPaths(items []ToolItem) {
	for i := range items {
		it := &items[i]
		if it.Available {
			continue
		}
		if it.Path == "" && filepath.IsAbs(it.Source) {
			it.Path = it.Source
		}
		if it.Path == "" || !onDisk(it.Path) {
			it.Path = ""
			continue
		}
		if it.Kind == ToolKindSkill {
			if md := filepath.Join(it.Path, "SKILL.md"); onDisk(md) {
				it.Path = md
			}
			continue
		}
		for j := range it.Skills {
			if md := filepath.Join(it.Path, "skills", it.Skills[j].Name, "SKILL.md"); onDisk(md) {
				it.Skills[j].Path = md
			}
		}
	}
}

func onDisk(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
