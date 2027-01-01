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
		if !a.running() {
			return
		}
		a.emit(name, data...)
	})
	a.lsp = m
	return m
}

// codeRoot is the folder of a checkout whose code can be looked into. Home is
// not one: a language server started there would index everything in it.
func (a *App) codeRoot(checkout string) (string, bool) {
	if checkout == project.HomeID {
		return "", false
	}
	return a.checkoutRoot(checkout)
}

func (a *App) LspEnsure(checkout, languageID string) lsp.ServerStatus {
	m := a.ensureLSP()
	root, ok := a.codeRoot(checkout)
	if !ok {
		return lsp.ServerStatus{
			ProjectID: checkout, LanguageID: languageID,
			State: lsp.StateUnavailable, Detail: "Project not found",
		}
	}
	return m.Ensure(checkout, root, languageID)
}

func (a *App) LspRequest(checkout, languageID, method string, params interface{}) lsp.Response {
	m := a.ensureLSP()
	root, ok := a.codeRoot(checkout)
	if !ok {
		return lsp.Response{Error: "Project not found"}
	}
	return m.Request(checkout, root, languageID, method, params)
}

// LspNotify reports whether a running server took the notification.
func (a *App) LspNotify(checkout, languageID, method string, params interface{}) bool {
	m := a.ensureLSP()
	root, ok := a.codeRoot(checkout)
	if !ok {
		return false
	}
	return m.Notify(checkout, root, languageID, method, params)
}

// LspShutdown stops a project's servers, its worktrees' included.
func (a *App) LspShutdown(projectID string) {
	a.stopLanguageServers(func(checkout string) bool {
		id, _ := splitCheckoutID(checkout)
		return id == projectID
	})
}

func (a *App) stopLanguageServers(of func(checkout string) bool) {
	lspInitMu.Lock()
	m := a.lsp
	lspInitMu.Unlock()
	if m == nil {
		return
	}
	// Dispose can wait on a slow server; don't hold up the caller.
	go m.Shutdown(of)
}

func (a *App) LspLanguageForPath(path string) string {
	return lsp.LanguageIDForPath(path)
}
