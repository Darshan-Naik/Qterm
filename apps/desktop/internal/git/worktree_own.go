package git

import (
	"path/filepath"
	"strings"
)

// OwnWorktrees narrows a repository's worktrees to the main checkout, the ones
// in its .worktree folder, where everything Qterm makes goes, and any other
// that one of folders is in. A repository can carry any number made by other
// tools and by hand, and those aren't Qterm's to show.
func OwnWorktrees(trees []Worktree, folders []string) []Worktree {
	if len(trees) == 0 {
		return trees
	}
	own := filepath.Join(realPath(trees[0].Path), WorktreeDir)
	var used []string // resolved only when a worktree from elsewhere turns up
	out := make([]Worktree, 0, len(trees))
	for i, t := range trees {
		at := realPath(t.Path)
		if i == 0 || t.Main || inFolder(at, own) {
			out = append(out, t)
			continue
		}
		if used == nil {
			used = make([]string, 0, len(folders))
			for _, f := range folders {
				used = append(used, realPath(f))
			}
		}
		for _, f := range used {
			if inFolder(f, at) {
				out = append(out, t)
				break
			}
		}
	}
	return out
}

func inFolder(path, folder string) bool {
	return path == folder || strings.HasPrefix(path, folder+string(filepath.Separator))
}

// realPath is path as git reports it, links resolved (/tmp is /private/tmp).
func realPath(path string) string {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		return real
	}
	return filepath.Clean(path)
}
