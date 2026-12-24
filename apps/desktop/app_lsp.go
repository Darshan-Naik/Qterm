package main

import (
	"path/filepath"
	"sync"

	"qterm/internal/lsp"
	"qterm/internal/project"
)

// lspInitMu guards the lazy creation of the manager: two editors opening at
// once must not each build one (the loser's servers would leak).
var lspInitMu sync.Mutex

func (a *App) ensureLSP() *lsp.Manager {
	lspInitMu.Lock()
	defer lspInitMu.Unlock()
	if a.lsp != nil {
		return a.lsp
	}
	dataDir := ""
	if a.store != nil {
		dataDir = filepath.Join(a.store.DataDir(), "lsp")
	}
	m := lsp.NewManager(dataDir)
	m.SetEmit(func(name string, data ...interface{}) {
		if a.app == nil {
			return
		}
		a.emit(name, data...)
	})
	a.lsp = m
	return m
}

// codeRoot is the folder of a project whose code can be looked into. Home is
// not one: a language server started there would index everything in it.
func (a *App) codeRoot(projectID string) (string, bool) {
	if projectID == project.HomeID {
		return "", false
	}
	return a.projectPath(projectID)
}

func (a *App) LspEnsure(projectID, languageID string) lsp.ServerStatus {
	m := a.ensureLSP()
	root, ok := a.codeRoot(projectID)
	if !ok {
		return lsp.ServerStatus{
			ProjectID: projectID, LanguageID: languageID,
			State: lsp.StateUnavailable, Detail: "Project not found",
		}
	}
	return m.Ensure(projectID, root, languageID)
}

func (a *App) LspRequest(projectID, languageID, method string, params interface{}) lsp.Response {
	m := a.ensureLSP()
	root, ok := a.codeRoot(projectID)
	if !ok {
		return lsp.Response{Error: "Project not found"}
	}
	return m.Request(projectID, root, languageID, method, params)
}

// LspNotify reports whether a running server took the notification.
func (a *App) LspNotify(projectID, languageID, method string, params interface{}) bool {
	m := a.ensureLSP()
	root, ok := a.codeRoot(projectID)
	if !ok {
		return false
	}
	return m.Notify(projectID, root, languageID, method, params)
}

func (a *App) LspShutdown(projectID string) {
	lspInitMu.Lock()
	m := a.lsp
	lspInitMu.Unlock()
	if m == nil {
		return
	}
	// Dispose can wait on a slow server; don't hold up the caller.
	go m.ShutdownProject(projectID)
}

func (a *App) LspLanguageForPath(path string) string {
	return lsp.LanguageIDForPath(path)
}
