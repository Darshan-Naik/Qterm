package main

import (
	"strings"

	"qterm/internal/devtools"
)

// CheckDevTools lists what the project at path is missing for git and pull
// requests (git, Git LFS, the GitHub CLI and its sign-in), each with its fix.
func (a *App) CheckDevTools(path string, fresh bool) []devtools.Problem {
	return devtools.Cached(strings.TrimSpace(path), fresh)
}
