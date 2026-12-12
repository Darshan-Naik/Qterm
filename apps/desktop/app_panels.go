package main

import (
	"fmt"
	"net/url"
	"strings"

	"qterm/internal/appwin"
	"qterm/internal/deeplink"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	panelMinW = 720
	panelMinH = 480
	panelDefW = 960
	panelDefH = 720
)

// OpenPanelWindow creates (if needed) and focuses an undocked panel window.
// kind is review | diff | browser | session. params become URL query keys.
func (a *App) OpenPanelWindow(kind string, params map[string]string) error {
	if a == nil || a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	kind = strings.ToLower(strings.TrimSpace(kind))
	if !appwin.IsPanel(kind) {
		return fmt.Errorf("unknown panel kind")
	}
	w, err := a.ensurePanelWindow(kind, params)
	if err != nil {
		return err
	}
	w.Show()
	w.UnMinimise()
	w.Focus()
	a.emit("panel:opened", map[string]any{"kind": kind, "params": params})
	return nil
}

// ClosePanelWindow hides an undocked panel window when present.
func (a *App) ClosePanelWindow(kind string) bool {
	kind = strings.ToLower(strings.TrimSpace(kind))
	if !appwin.IsPanel(kind) {
		return false
	}
	ok := a.HideNamedWindow(kind)
	if ok {
		a.emit("panel:closed", map[string]any{"kind": kind})
	}
	return ok
}

// IsPanelWindowOpen reports whether a named panel window is registered and visible.
func (a *App) IsPanelWindowOpen(kind string) bool {
	kind = strings.ToLower(strings.TrimSpace(kind))
	if a == nil || a.windows == nil || !appwin.IsPanel(kind) {
		return false
	}
	w, ok := a.windows.Get(kind)
	return ok && w != nil && w.IsVisible()
}

// HandleDeepLink focuses or opens the target described by a qterm:// URL.
func (a *App) HandleDeepLink(raw string) bool {
	action, ok := deeplink.Parse(raw)
	if !ok {
		return false
	}
	switch action.Kind {
	case "session":
		if action.SessionID == "" {
			return false
		}
		a.emit("deeplink:session", map[string]any{"sessionId": action.SessionID})
		_ = a.ShowNamedWindow(appwin.Main)
		return true
	case "project":
		if action.ProjectID == "" {
			return false
		}
		a.emit("deeplink:project", map[string]any{"projectId": action.ProjectID})
		_ = a.ShowNamedWindow(appwin.Main)
		return true
	case "panel":
		params := map[string]string{}
		if action.ProjectID != "" {
			params["projectId"] = action.ProjectID
		}
		if action.SessionID != "" {
			params["sessionId"] = action.SessionID
		}
		_ = a.OpenPanelWindow(action.Panel, params)
		return true
	default:
		return false
	}
}

func (a *App) ensurePanelWindow(kind string, params map[string]string) (application.Window, error) {
	if w, ok := a.windows.Get(kind); ok && w != nil {
		// Refresh URL query so the secondary window can re-read target params.
		if u := panelURL(kind, params); u != "" {
			w.SetURL(u)
		}
		return w, nil
	}
	title := panelTitle(kind)
	u := panelURL(kind, params)
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             kind,
		Title:            title,
		Width:            panelDefW,
		Height:           panelDefH,
		MinWidth:         panelMinW,
		MinHeight:        panelMinH,
		BackgroundColour: application.NewRGB(37, 37, 37),
		URL:              u,
		Hidden:           true,
		Mac: application.MacWindow{
			TitleBar:   application.MacTitleBarHidden,
			Appearance: application.NSAppearanceNameDarkAqua,
		},
	})
	if err != nil {
		return nil, err
	}
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideNamedWindow(kind)
		a.emit("panel:closed", map[string]any{"kind": kind})
	})
	return w, nil
}

func panelTitle(kind string) string {
	switch kind {
	case appwin.Review:
		return "Review"
	case appwin.Diff:
		return "Diff"
	case appwin.Browser:
		return "Browser"
	case appwin.Session:
		return "Session"
	default:
		return "Qterm"
	}
}

func panelURL(kind string, params map[string]string) string {
	q := url.Values{}
	q.Set("window", kind)
	for k, v := range params {
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		if k == "" || v == "" || k == "window" {
			continue
		}
		q.Set(k, v)
	}
	return "/?" + q.Encode()
}
