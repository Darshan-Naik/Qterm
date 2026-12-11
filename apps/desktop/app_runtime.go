package main

import (
	"context"
	"qterm/internal/appwin"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// attach wires the Wails v3 application and named-window registry.
func (a *App) attach(app *application.App) {
	if a == nil || app == nil {
		return
	}
	a.app = app
	a.windows = appwin.New(app)
}

// ServiceName keeps frontend bindings under the familiar "App" service.
func (a *App) ServiceName() string { return "App" }

// ServiceStartup runs after the Wails application is ready.
func (a *App) ServiceStartup(_ context.Context, _ application.ServiceOptions) error {
	a.startup()
	return nil
}

// ServiceShutdown is a no-op; cleanup runs from application OnShutdown so it
// still executes if service shutdown ordering changes.
func (a *App) ServiceShutdown() error { return nil }

func (a *App) emit(name string, data ...any) {
	if a == nil || a.app == nil || name == "" {
		return
	}
	a.app.Event.Emit(name, data...)
}

func (a *App) mainWindow() (application.Window, bool) {
	if a == nil || a.windows == nil {
		return nil, false
	}
	return a.windows.Main()
}

// ShowNamedWindow shows and focuses a previously created named window.
func (a *App) ShowNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	return a.windows.Show(name)
}

// HideNamedWindow hides a named window when it exists.
func (a *App) HideNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	return a.windows.Hide(name)
}

// HasNamedWindow reports whether a named window is currently registered.
func (a *App) HasNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	_, ok := a.windows.Get(name)
	return ok
}

func (a *App) openDirectoryDialog(title string) (string, error) {
	if a == nil || a.app == nil {
		return "", nil
	}
	dialog := a.app.Dialog.OpenFile()
	if title != "" {
		dialog.SetTitle(title)
	}
	return dialog.
		CanChooseFiles(false).
		CanChooseDirectories(true).
		PromptForSingleSelection()
}

type fileDialogFilter struct {
	DisplayName string
	Pattern     string
}

func (a *App) openFileDialog(title string, filters []fileDialogFilter) (string, error) {
	if a == nil || a.app == nil {
		return "", nil
	}
	dialog := a.app.Dialog.OpenFile()
	if title != "" {
		dialog.SetTitle(title)
	}
	dialog.CanChooseDirectories(false).CanChooseFiles(true)
	for _, f := range filters {
		dialog.AddFilter(f.DisplayName, f.Pattern)
	}
	return dialog.PromptForSingleSelection()
}
