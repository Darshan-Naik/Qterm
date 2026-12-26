package fsx

import (
	"os"
	"path/filepath"
	"strings"
)

func ExpandHome(p string) string {
	p = strings.TrimSpace(p)
	if p == "~" {
		home, err := os.UserHomeDir()
		if err != nil {
			return p
		}
		return home
	}
	if strings.HasPrefix(p, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return p
		}
		return filepath.Join(home, p[2:])
	}
	return p
}

func IsInside(root, target string) bool {
	r, err := filepath.Abs(root)
	if err != nil {
		return false
	}
	t, err := filepath.Abs(target)
	if err != nil {
		return false
	}
	r = filepath.Clean(r)
	t = filepath.Clean(t)
	if !lexicalInside(r, t) {
		return false
	}
	realRoot, err := filepath.EvalSymlinks(r)
	if err != nil {
		if os.IsNotExist(err) {
			return true
		}
		return false
	}
	realTarget, ok := resolveWithSymlinks(t)
	if !ok {
		return false
	}
	return lexicalInside(filepath.Clean(realRoot), filepath.Clean(realTarget))
}

func lexicalInside(root, target string) bool {
	if target == root {
		return true
	}
	rel, err := filepath.Rel(root, target)
	if err != nil {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator))
}

// resolveWithSymlinks resolves symlinks for target or, when target does not yet
// exist, for its deepest existing ancestor joined with the remaining path tail.
func resolveWithSymlinks(target string) (string, bool) {
	if realPath, err := filepath.EvalSymlinks(target); err == nil {
		return realPath, true
	} else if !os.IsNotExist(err) {
		return "", false
	}
	cur := target
	var tail []string
	for {
		parent := filepath.Dir(cur)
		if parent == cur {
			return target, true
		}
		tail = append(tail, filepath.Base(cur))
		cur = parent
		if realParent, err := filepath.EvalSymlinks(cur); err == nil {
			parts := make([]string, 0, len(tail)+1)
			parts = append(parts, realParent)
			for i := len(tail) - 1; i >= 0; i-- {
				parts = append(parts, tail[i])
			}
			return filepath.Join(parts...), true
		} else if !os.IsNotExist(err) {
			return "", false
		}
	}
}

func CleanRel(rel string) string {
	rel = strings.Trim(rel, `/\`)
	rel = filepath.ToSlash(rel)
	if rel == "." {
		return ""
	}
	return rel
}

func AbsInProject(projectPath, rel string) (string, bool) {
	rel = CleanRel(rel)
	abs := projectPath
	if rel != "" {
		abs = filepath.Join(projectPath, filepath.FromSlash(rel))
	}
	if !IsInside(projectPath, abs) {
		return "", false
	}
	return abs, true
}

func ToProjectRel(projectPath, absPath string) string {
	rel, err := filepath.Rel(projectPath, absPath)
	if err != nil {
		return filepath.ToSlash(absPath)
	}
	return filepath.ToSlash(rel)
}
