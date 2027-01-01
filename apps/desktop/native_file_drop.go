//go:build !engine

package main

import (
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Files and folders dragged onto the main window from outside. Where they land
// is the page's to decide (frontend app/subscribeFileDrop.ts); it can't see what
// is being dragged until then, so it is told when that is folders alone.

func (a *App) watchFileDrops(w application.Window) {
	w.OnWindowEvent(events.Mac.WindowFileDraggingEntered, func(*application.WindowEvent) {
		if application.InvokeSyncWithResult(draggingOnlyFolders) {
			a.emit("app:folders-over", true)
		}
	})
	w.OnWindowEvent(events.Mac.WindowFileDraggingExited, func(*application.WindowEvent) { a.emit("app:folders-over", false) })
	w.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		a.emit("app:folders-over", false)
		if e == nil || e.Context() == nil {
			return
		}
		paths := e.Context().DroppedFiles()
		x, y := 0, 0
		if details := e.Context().DropTargetDetails(); details != nil {
			x, y = details.X, details.Y
		}
		a.emit("app:file-drop", map[string]any{"x": x, "y": y, "paths": paths, "folders": onlyFolders(paths)})
	})
}

// onlyFolders reports whether every path is a folder.
func onlyFolders(paths []string) bool {
	for _, path := range paths {
		if st, err := os.Stat(path); err != nil || !st.IsDir() {
			return false
		}
	}
	return len(paths) > 0
}
