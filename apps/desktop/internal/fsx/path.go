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
	if t == r {
		return true
	}
	rel, err := filepath.Rel(r, t)
	if err != nil {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator))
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
