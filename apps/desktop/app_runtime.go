package main

import (
	"context"
	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// macChromeTitleBar configures a transparent, full-size-content macOS titlebar
// with the compact unified toolbar style (40pt height, traffic lights centered
// at y=20pt to match --titlebar-height: 40px and ending at x=72pt).
var macChromeTitleBar = application.MacTitleBar{
	AppearsTransparent:   true,
	Hide:                 false,
	HideTitle:            true,
	FullSizeContent:      true,
	UseToolbar:           true,
	HideToolbarSeparator: true,
	ToolbarStyle:         application.MacToolbarStyleUnifiedCompact,
}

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

// emitToMain sends an event to the main window alone, for what only it can do
// or answer. False when there is no window to send it to.
func (a *App) emitToMain(name string, data any) bool {
	w, ok := a.mainWindow()
	if !ok || w == nil {
		return false
	}
	w.DispatchWailsEvent(&application.CustomEvent{Name: name, Data: data})
	return true
}

// bindWindowFullscreenEvents pushes fullscreen transitions for a window to the
// frontend so titlebar chrome collapses or restores --traffic-inset live.
func (a *App) bindWindowFullscreenEvents(w application.Window) {
	if a == nil || w == nil {
		return
	}
	name := w.Name()
	emit := func(fullscreen bool) {
		a.emit("window:fullscreen", map[string]any{
			"window":     name,
			"fullscreen": fullscreen,
		})
	}
	w.OnWindowEvent(events.Mac.WindowWillEnterFullScreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Mac.WindowDidEnterFullScreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Mac.WindowWillExitFullScreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Mac.WindowDidExitFullScreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Common.WindowFullscreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Common.WindowUnFullscreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Common.WindowRuntimeReady, func(_ *application.WindowEvent) {
		emit(w.IsFullscreen())
	})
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
