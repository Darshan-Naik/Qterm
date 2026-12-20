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

// parsePanelKey parses an undocked panel window key.
// Supports singleton kinds ("review", "diff", "browser", "session") as well as
// per-session keys ("session:<sessionID>") so multiple sessions can be undocked
// into separate floating windows at once.
func parsePanelKey(raw string) (baseKind, windowKey, sessionID string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", "", false
	}
	if prefix, rest, found := strings.Cut(raw, ":"); found {
		if strings.ToLower(strings.TrimSpace(prefix)) == appwin.Session {
			sid := strings.TrimSpace(rest)
			if sid == "" {
				return "", "", "", false
			}
			return appwin.Session, appwin.Session + ":" + sid, sid, true
		}
		return "", "", "", false
	}
	lower := strings.ToLower(raw)
	if !appwin.IsPanel(lower) {
		return "", "", "", false
	}
	return lower, lower, "", true
}

// OpenPanelWindow creates (if needed) and focuses an undocked panel window.
// kind is review | diff | browser | session | session:<sessionID>.
// params become URL query keys.
func (a *App) OpenPanelWindow(kind string, params map[string]string) error {
	if a == nil || a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	baseKind, windowKey, sid, ok := parsePanelKey(kind)
	if !ok {
		return fmt.Errorf("unknown panel kind")
	}
	merged := make(map[string]string, len(params)+1)
	for k, v := range params {
		merged[k] = v
	}
	if sid != "" && strings.TrimSpace(merged["sessionId"]) == "" {
		merged["sessionId"] = sid
	}
	w, err := a.ensurePanelWindow(baseKind, windowKey, merged)
	if err != nil {
		return err
	}
	w.Show()
	w.UnMinimise()
	w.Focus()
	a.emit("panel:opened", map[string]any{"kind": windowKey, "panel": baseKind, "params": merged})
	return nil
}

// ClosePanelWindow hides an undocked panel window when present.
func (a *App) ClosePanelWindow(kind string) bool {
	_, windowKey, _, ok := parsePanelKey(kind)
	if !ok {
		return false
	}
	closed := a.HideNamedWindow(windowKey)
	if closed {
		a.emit("panel:closed", map[string]any{"kind": windowKey})
	}
	return closed
}

// IsPanelWindowOpen reports whether a named panel window is registered and visible.
func (a *App) IsPanelWindowOpen(kind string) bool {
	_, windowKey, _, ok := parsePanelKey(kind)
	if a == nil || a.windows == nil || !ok {
		return false
	}
	w, exists := a.windows.Get(windowKey)
	return exists && w != nil && w.IsVisible()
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
	case "orchestrator", "automation":
		if action.Target == "" {
			return false
		}
		a.emit("deeplink:"+action.Kind, map[string]any{"id": action.Target})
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
	case "extension", "extension-install":
		return a.handleExtensionLink(action.Extension, action.URL)
	case "open":
		_, ok := a.openFolderAsProject(action.Path)
		return ok
	case "new":
		return a.startSessionFromLink(action)
	default:
		return false
	}
}

func (a *App) ensurePanelWindow(baseKind, windowKey string, params map[string]string) (application.Window, error) {
	if w, ok := a.windows.Get(windowKey); ok && w != nil {
		// Refresh URL query so the secondary window can re-read target params.
		if u := panelURL(baseKind, params); u != "" {
			w.SetURL(u)
		}
		return w, nil
	}
	title := a.panelWindowTitle(baseKind, params)
	u := panelURL(baseKind, params)
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             windowKey,
		Title:            title,
		Width:            panelDefW,
		Height:           panelDefH,
		MinWidth:         panelMinW,
		MinHeight:        panelMinH,
		BackgroundColour: application.NewRGB(37, 37, 37),
		URL:              u,
		Hidden:           true,
		KeyBindings: map[string]func(window application.Window){
			"CmdOrCtrl+f": func(_ application.Window) {
				a.emit("app:find", baseKind)
			},
		},
		Mac: application.MacWindow{
			TitleBar:   macChromeTitleBar,
			Appearance: application.NSAppearanceNameDarkAqua,
		},
	})
	if err != nil {
		return nil, err
	}
	a.bindWindowFullscreenEvents(w)
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideNamedWindow(windowKey)
		a.emit("panel:closed", map[string]any{"kind": windowKey})
	})
	return w, nil
}

func (a *App) panelWindowTitle(baseKind string, params map[string]string) string {
	if baseKind == appwin.Session {
		if sid := strings.TrimSpace(params["sessionId"]); sid != "" {
			if meta, ok := a.sessionMeta(sid); ok && strings.TrimSpace(meta.Name) != "" {
				return strings.TrimSpace(meta.Name)
			}
		}
	}
	return panelTitle(baseKind)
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
