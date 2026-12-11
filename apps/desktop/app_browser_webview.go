package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/browser"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// browserSurface opens one named Wails webview per browser tab.
type browserSurface struct {
	app    *App
	bridge *browser.EvalBridge
}

func (s *browserSurface) EnsurePage(tabID, title, url string) error {
	if s == nil || s.app == nil || s.app.windows == nil {
		return fmt.Errorf("window registry is not ready")
	}
	name := appwin.BrowserTab(tabID)
	if name == "" {
		return fmt.Errorf("Need a tab id.")
	}
	if w, ok := s.app.windows.Get(name); ok && w != nil {
		w.SetTitle(windowTitle(title, url))
		w.SetURL(url)
		return nil
	}
	w, err := s.app.windows.Ensure(application.WebviewWindowOptions{
		Name:             name,
		Title:            windowTitle(title, url),
		Width:            1100,
		Height:           760,
		MinWidth:         480,
		MinHeight:        320,
		URL:              url,
		Hidden:           true,
		BackgroundColour: application.NewRGB(28, 28, 28),
		Mac: application.MacWindow{
			Appearance: application.NSAppearanceNameDarkAqua,
		},
	})
	if err != nil {
		return err
	}
	w.OnWindowEvent(events.Common.WindowClosing, func(_ *application.WindowEvent) {
		// User closed the webview: drop the tracked tab without re-closing.
		if s.app.browser != nil && s.app.browser.Forget(tabID) {
			s.app.emit("browser:changed", nil)
		}
	})
	return nil
}

func (s *browserSurface) NavigatePage(tabID, title, url string) error {
	if s == nil || s.app == nil || s.app.windows == nil {
		return fmt.Errorf("window registry is not ready")
	}
	name := appwin.BrowserTab(tabID)
	w, ok := s.app.windows.Get(name)
	if !ok || w == nil {
		return s.EnsurePage(tabID, title, url)
	}
	w.SetTitle(windowTitle(title, url))
	w.SetURL(url)
	return nil
}

func (s *browserSurface) FocusPage(tabID string) error {
	if s == nil || s.app == nil || s.app.windows == nil {
		return fmt.Errorf("window registry is not ready")
	}
	name := appwin.BrowserTab(tabID)
	if !s.app.windows.Show(name) {
		return fmt.Errorf("No in-app window for that tab.")
	}
	return nil
}

func (s *browserSurface) ClosePage(tabID string) error {
	if s == nil || s.app == nil || s.app.windows == nil {
		return nil
	}
	s.app.windows.Close(appwin.BrowserTab(tabID))
	return nil
}

func (s *browserSurface) ReloadPage(tabID string) error {
	if s == nil || s.app == nil || s.app.windows == nil {
		return fmt.Errorf("window registry is not ready")
	}
	w, ok := s.app.windows.Get(appwin.BrowserTab(tabID))
	if !ok || w == nil {
		return fmt.Errorf("No in-app window for that tab.")
	}
	w.Reload()
	return nil
}

func (s *browserSurface) Eval(tabID, body string, timeout time.Duration) (json.RawMessage, error) {
	if s == nil || s.app == nil || s.app.windows == nil {
		return nil, fmt.Errorf("window registry is not ready")
	}
	if s.bridge == nil {
		return nil, fmt.Errorf("eval bridge is not ready")
	}
	w, ok := s.app.windows.Get(appwin.BrowserTab(tabID))
	if !ok || w == nil {
		return nil, fmt.Errorf("No in-app window for that tab.")
	}
	return s.bridge.Run(body, timeout, func(script string) {
		w.ExecJS(script)
	})
}

func windowTitle(title, url string) string {
	title = strings.TrimSpace(title)
	if title != "" && title != url {
		return title
	}
	url = strings.TrimSpace(url)
	if url == "" {
		return "Browser"
	}
	return url
}
