//go:build !engine

package main

import (
	"encoding/json"
	"fmt"
	"net/url"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"qterm/internal/appext"
	"qterm/internal/appwin"
)

func (c *appextCallbacks) OpenExtensionWindow(extensionID, windowID string, params map[string]any) error {
	return c.app.openExtensionWindow(extensionID, windowID, params)
}

// OpenAppExtensionWindow opens one of an extension's windows for a command
// that names it (open: "window:<id>").
func (a *App) OpenAppExtensionWindow(extensionID, windowID string) error {
	return a.openExtensionWindow(extensionID, windowID, nil)
}

func (c *appextCallbacks) CloseExtensionWindow(extensionID, windowID string) error {
	name := appwin.Extension(extensionID, windowID)
	if c.app.windows == nil {
		return fmt.Errorf("The app is not ready.")
	}
	if !c.app.windows.Close(name) {
		return nil
	}
	return nil
}

func (c *appextCallbacks) CloseExtensionWindows(extensionID string) {
	if c.app == nil || c.app.appext == nil || c.app.windows == nil {
		return
	}
	ext := c.app.appext.Registry().Get(extensionID)
	if ext == nil || ext.Manifest == nil {
		return
	}
	for _, w := range ext.Manifest.Contributes.Windows {
		_ = c.app.windows.Close(appwin.Extension(extensionID, w.ID))
	}
}

func (a *App) openExtensionWindow(extensionID, windowID string, params map[string]any) error {
	if a == nil || a.windows == nil || a.appext == nil {
		return fmt.Errorf("The app is not ready.")
	}
	ext := a.appext.Registry().Active(extensionID)
	if ext == nil || ext.Manifest == nil {
		return fmt.Errorf("This extension is switched off.")
	}
	var spec *appext.Window
	for i := range ext.Manifest.Contributes.Windows {
		if ext.Manifest.Contributes.Windows[i].ID == windowID {
			spec = &ext.Manifest.Contributes.Windows[i]
			break
		}
	}
	if spec == nil {
		return fmt.Errorf("The extension has no window %q.", windowID)
	}

	name := appwin.Extension(extensionID, windowID)
	if w, ok := a.windows.Get(name); ok && w != nil {
		w.Show()
		w.UnMinimise()
		w.Focus()
		return nil
	}

	width := spec.Width
	if width <= 0 {
		width = 900
	}
	height := spec.Height
	if height <= 0 {
		height = 640
	}
	minW := spec.MinWidth
	if minW <= 0 {
		minW = 160
	}
	minH := spec.MinHeight
	if minH <= 0 {
		minH = 100
	}
	resizable := true
	if spec.Resizable != nil {
		resizable = *spec.Resizable
	}
	frameless := false
	if spec.Frame != nil && !*spec.Frame {
		frameless = true
	}
	alwaysOnTop := false
	if spec.AlwaysOnTop != nil {
		alwaysOnTop = *spec.AlwaysOnTop
	}
	transparent := false
	if spec.Transparent != nil {
		transparent = *spec.Transparent
	}

	q := url.Values{}
	q.Set("window", "extension")
	q.Set("ext", extensionID)
	q.Set("win", windowID)
	if raw, err := json.Marshal(params); err == nil && len(params) > 0 {
		q.Set("params", string(raw))
	}
	if transparent {
		q.Set("transparent", "1")
	}
	opts := application.WebviewWindowOptions{
		Name:          name,
		Title:         spec.Title,
		Width:         width,
		Height:        height,
		MinWidth:      minW,
		MinHeight:     minH,
		DisableResize: !resizable,
		Frameless:     frameless,
		AlwaysOnTop:   alwaysOnTop,
		URL:           "/?" + q.Encode(),
		Mac: application.MacWindow{
			Appearance: application.NSAppearanceNameDarkAqua,
		},
	}
	if transparent {
		opts.BackgroundColour = application.NewRGBA(0, 0, 0, 0)
		opts.Mac.Backdrop = application.MacBackdropTransparent
	} else {
		opts.BackgroundColour = application.NewRGB(11, 11, 13)
	}

	w, err := a.windows.Ensure(opts)
	if err != nil {
		return err
	}
	extID := extensionID
	winID := windowID
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		_ = e
		_ = a.windows.Close(appwin.Extension(extID, winID))
	})
	w.Show()
	w.Focus()
	return nil
}

// OpenAppExtensionPanel asks the main window UI to host a panel tab.
func (a *App) OpenAppExtensionPanel(extensionID, panelID string) {
	if a == nil || a.app == nil {
		return
	}
	a.emit("appext:ui", map[string]any{
		"extensionId": extensionID,
		"action":      "openPanel",
		"params":      map[string]any{"panel": panelID},
	})
}
