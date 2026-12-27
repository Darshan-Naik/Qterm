package main

import (
	"context"
	"path/filepath"
	"time"

	"qterm/internal/codenav"
	"qterm/internal/lsp"
)

const findReferencesTimeout = 15 * time.Second

// NavFollowLazy is where the lazy wrapper at a place really leads, or nil when
// there is no wrapper there. text is the file's unsaved content, if any.
func (a *App) NavFollowLazy(checkout string, at codenav.Target, text *string) *codenav.Target {
	root, ok := a.codeRoot(checkout)
	if !ok {
		return nil
	}
	m := a.ensureLSP()
	return codenav.FollowLazy(root, at, text, func(at codenav.Target, text *string) (codenav.Target, bool) {
		found, err := m.Definition(checkout, root, at.Path, lsp.Position{Line: at.Line - 1, Character: at.Column - 1}, text)
		if err != nil || len(found) == 0 {
			return codenav.Target{}, false
		}
		start := found[0].Start
		return codenav.Target{Path: found[0].Path, Line: start.Line + 1, Column: start.Character + 1}, true
	})
}

// NavResolveImport finds where the import or name at a place leads without a
// language server. path is relative to the checkout, or absolute with no checkout for a
// file outside of one.
func (a *App) NavResolveImport(checkout, path, text string, line, column int) *codenav.Target {
	if checkout == "" && filepath.IsAbs(path) {
		return codenav.ResolveImport(filepath.Dir(path), path, text, line, column)
	}
	root, ok := a.codeRoot(checkout)
	if !ok {
		return nil
	}
	return codenav.ResolveImport(root, filepath.Join(root, filepath.FromSlash(path)), text, line, column)
}

// NavFileReferences is everywhere a project file is imported.
func (a *App) NavFileReferences(checkout, path string, dynamicOnly bool) []codenav.Reference {
	root, ok := a.codeRoot(checkout)
	if !ok {
		return []codenav.Reference{}
	}
	ctx, cancel := context.WithTimeout(context.Background(), findReferencesTimeout)
	defer cancel()
	return codenav.FileReferences(ctx, root, path, dynamicOnly)
}

// NavSnippets reads the given lines, one answer each.
func (a *App) NavSnippets(lines []codenav.LineRef) []codenav.Snippet {
	return codenav.Snippets(lines)
}
