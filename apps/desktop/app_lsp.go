package main

import (
	"path/filepath"

	"qterm/internal/lsp"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) ensureLSP() {
	if a.lsp != nil {
		return
	}
	dataDir := ""
	if a.store != nil {
		dataDir = filepath.Join(a.store.DataDir(), "lsp")
	}
	a.lsp = lsp.NewManager(dataDir)
	a.lsp.SetEmit(func(name string, data ...interface{}) {
		if a.ctx == nil {
			return
		}
		runtime.EventsEmit(a.ctx, name, data...)
	})
}

func (a *App) LspEnsure(projectID, languageID string) lsp.ServerStatus {
	a.ensureLSP()
	root, ok := a.projectPath(projectID)
	if !ok {
		return lsp.ServerStatus{
			ProjectID: projectID, LanguageID: languageID,
			State: lsp.StateUnavailable, Detail: "Project not found",
		}
	}
	return a.lsp.Ensure(projectID, root, languageID)
}

func (a *App) LspRequest(projectID, languageID, method string, params interface{}) lsp.Response {
	a.ensureLSP()
	root, ok := a.projectPath(projectID)
	if !ok {
		return lsp.Response{Error: "Project not found"}
	}
	return a.lsp.Request(projectID, root, languageID, method, params)
}

func (a *App) LspNotify(projectID, languageID, method string, params interface{}) {
	a.ensureLSP()
	root, ok := a.projectPath(projectID)
	if !ok {
		return
	}
	a.lsp.Notify(projectID, root, languageID, method, params)
}

func (a *App) LspShutdown(projectID string) {
	if a.lsp == nil {
		return
	}
	a.lsp.ShutdownProject(projectID)
}

func (a *App) LspLanguageForPath(path string) string {
	return lsp.LanguageIDForPath(path)
}
