package main

import (
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/project"
	"qterm/internal/symbols"
)

func (a *App) projectPath(projectID string) (string, bool) {
	if a.projects == nil {
		return "", false
	}
	p, ok := a.projects.Get(projectID)
	if !ok || p.Path == "" {
		return "", false
	}
	return p.Path, true
}

// FsWatch follows a folder: "fs:changed" {path} says when files in it, or its
// git state, changed. False when changes can't be followed here.
func (a *App) FsWatch(path string) bool {
	return fsx.Watch(strings.TrimSpace(path))
}

func (a *App) FsReadDir(projectID, path string) []fsx.DirEntry {
	root, ok := a.projectPath(projectID)
	if !ok {
		return []fsx.DirEntry{}
	}
	return fsx.ReadDir(root, path)
}

func (a *App) FsReadFile(projectID, path string) fsx.FileRead {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.FileRead{Path: path, Kind: "error", Error: "Project not found"}
	}
	return fsx.ReadFile(root, path)
}

func (a *App) FsReadAbsolute(path string) fsx.FileRead {
	return fsx.ReadAbsolute(path)
}

// FsReadMedia reads an image, video, audio or PDF file for the viewer.
func (a *App) FsReadMedia(projectID, path string) fsx.MediaRead {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MediaRead{Path: path, Error: "Project not found"}
	}
	return fsx.ReadMedia(root, path)
}

func (a *App) FsReadMediaAbsolute(path string) fsx.MediaRead {
	return fsx.ReadMediaAbsolute(path)
}

func (a *App) FsWriteFile(projectID, path, content string) fsx.WriteResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.WriteResult{Error: "Project not found"}
	}
	return fsx.WriteFile(root, path, content)
}

func (a *App) FsWriteAbsolute(path, content string) fsx.WriteResult {
	return fsx.WriteAbsolute(path, content)
}

// FsMtimeAbsolute is a cheap change check for an open editor: the file's
// modification time in ms, or 0 when it is gone.
func (a *App) FsMtimeAbsolute(path string) int64 {
	st, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return st.ModTime().UnixMilli()
}

func (a *App) FsListFiles(projectID string) []string {
	if projectID == project.HomeID {
		return []string{}
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return []string{}
	}
	return fsx.ListFiles(root)
}

func (a *App) FsListFilesVersioned(projectID string, knownVersion uint64) fsx.VersionedFiles {
	if projectID == project.HomeID {
		return fsx.VersionedFiles{Version: 0, Files: []string{}}
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.VersionedFiles{Version: 0, Files: []string{}}
	}
	return fsx.ListFilesVersioned(root, knownVersion)
}

func (a *App) FsSearchInFiles(projectID, query string, opts fsx.SearchOptions) []fsx.SearchMatch {
	if projectID == project.HomeID {
		return []fsx.SearchMatch{}
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return []fsx.SearchMatch{}
	}
	return fsx.Search(root, query, opts)
}

func (a *App) FsRename(projectID, fromPath, toPath string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.Rename(root, fromPath, toPath)
}

func (a *App) FsDelete(projectID, path string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.Delete(root, path)
}

func (a *App) FsCreateFile(projectID, parentPath, name string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.CreateFile(root, parentPath, name)
}

func (a *App) FsCreateDir(projectID, parentPath, name string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.CreateDir(root, parentPath, name)
}

func (a *App) FsCopy(projectID, fromPath, toParentPath, newName string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.Copy(root, fromPath, toParentPath, newName)
}

func (a *App) FsImportExternal(projectID, parentPath, externalAbsPath string) fsx.MutateResult {
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.ImportExternal(root, parentPath, externalAbsPath)
}

func (a *App) FsReveal(projectID, path string) fsx.MutateResult {
	if projectID == "" {
		return fsx.RevealAbsolute(path)
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return fsx.MutateResult{Error: "Project not found"}
	}
	return fsx.Reveal(root, path)
}

func (a *App) FsResolveExisting(cwd string, paths []string) []string {
	return fsx.ResolveExisting(cwd, paths)
}

// ResolveMentionedFiles is where the files an agent named in a reply are, "" for
// what isn't one: as written from its folder, else the one file of the project
// whose path ends that way.
func (a *App) ResolveMentionedFiles(cwd string, paths []string) []string {
	return fsx.ResolveMentioned(cwd, func() string { return a.projectRootOf(cwd) }, paths)
}

// projectRootOf is the checkout a folder is in: a worktree, or the project
// itself. "" outside them all. Home is not a project to look through.
func (a *App) projectRootOf(dir string) string {
	if dir = strings.TrimSpace(dir); dir == "" || a.projects == nil {
		return ""
	}
	dir = filepath.Clean(dir)
	id, root, inProject := a.findProjectByPath(dir)
	inProject = inProject && id != project.HomeID
	// A worktree may be inside the project's folder or anywhere else.
	for at := dir; at != filepath.Clean(root) || !inProject; at = filepath.Dir(at) {
		if st, err := os.Stat(filepath.Join(at, ".git")); err == nil && st.Mode().IsRegular() {
			return at
		}
		if at == filepath.Dir(at) {
			break
		}
	}
	if inProject {
		return root
	}
	return ""
}

func (a *App) ListProjectSymbols(projectID string) []symbols.Symbol {
	if projectID == project.HomeID {
		return []symbols.Symbol{}
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return []symbols.Symbol{}
	}
	return symbols.List(root)
}

func (a *App) ListProjectSymbolsVersioned(projectID string, knownVersion uint64) symbols.VersionedSymbols {
	if projectID == project.HomeID {
		return symbols.VersionedSymbols{Version: 0, Symbols: []symbols.Symbol{}}
	}
	root, ok := a.projectPath(projectID)
	if !ok {
		return symbols.VersionedSymbols{Version: 0, Symbols: []symbols.Symbol{}}
	}
	return symbols.ListVersioned(root, knownVersion)
}

func (a *App) GetGitReviewDiff(path string, scope git.ReviewScope) git.ReviewDiff {
	return git.GetReviewDiff(path, scope)
}

func (a *App) GetGitFileVersions(path, filePath string, staged bool, commit, oldPath, base string) git.FileVersions {
	return git.GetFileVersions(path, filePath, staged, commit, oldPath, base)
}
