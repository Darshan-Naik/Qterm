package main

import (
	"encoding/json"

	"qterm/internal/browser"
)

func (a *App) startBrowser() {
	if a.store == nil {
		return
	}
	// file:// pages only from the projects open in the app.
	browser.SetFileRoots(func() []string {
		if a.projects == nil {
			return nil
		}
		list := a.projects.List()
		roots := make([]string, 0, len(list))
		for _, p := range list {
			roots = append(roots, p.Path)
		}
		return roots
	})
	hist := browser.NewHistory(a.store.DataDir())
	a.browser = browser.NewManager(hist, func(url string) error {
		if a.app == nil {
			return &browserError{msg: "App is not ready."}
		}
		return a.app.Browser.OpenURL(url)
	})
	bridge, err := browser.StartEvalBridge()
	if err == nil {
		a.browser.SetBridge(bridge)
		surface := &browserSurface{app: a, bridge: bridge}
		a.browser.SetSurface(surface)
	}
}

// BrowserOpen opens a URL in an in-app webview and tracks a tab.
func (a *App) BrowserOpen(projectID, url string, focus bool) (browser.Tab, error) {
	if a.browser == nil {
		a.startBrowser()
	}
	tab, err := a.browser.Open(projectID, url, focus)
	if err != nil {
		return browser.Tab{}, err
	}
	a.emit("browser:changed", nil)
	if focus {
		a.emit("browser:open-panel", map[string]any{
			"projectId": projectID, "tabId": tab.ID,
		})
	}
	return tab, nil
}

// BrowserNavigate updates a tab URL and loads it in the in-app webview.
func (a *App) BrowserNavigate(tabID, url string) (browser.Tab, error) {
	if a.browser == nil {
		return browser.Tab{}, errBrowserNotReady()
	}
	tab, err := a.browser.Navigate(tabID, url)
	if err != nil {
		return browser.Tab{}, err
	}
	a.emit("browser:changed", nil)
	return tab, nil
}

// BrowserClose removes a tracked tab and its webview.
func (a *App) BrowserClose(tabID string) error {
	if a.browser == nil {
		return errBrowserNotReady()
	}
	if err := a.browser.Close(tabID); err != nil {
		return err
	}
	a.emit("browser:changed", nil)
	return nil
}

// BrowserListTabs returns open tabs (all projects when projectID is empty).
func (a *App) BrowserListTabs(projectID string) []browser.Tab {
	if a.browser == nil {
		return nil
	}
	var ids []string
	if projectID != "" {
		ids = []string{projectID}
	}
	return a.browser.List(ids)
}

// BrowserFocus selects a tab and shows its webview.
func (a *App) BrowserFocus(tabID string) error {
	if a.browser == nil {
		return errBrowserNotReady()
	}
	if err := a.browser.Focus(tabID); err != nil {
		return err
	}
	a.emit("browser:changed", nil)
	return nil
}

// BrowserReload reloads the tab webview.
func (a *App) BrowserReload(tabID string) error {
	if a.browser == nil {
		return errBrowserNotReady()
	}
	return a.browser.Reload(tabID)
}

// BrowserOpenExternal opens a URL in the system browser.
func (a *App) BrowserOpenExternal(url string) error {
	if a.browser == nil {
		a.startBrowser()
	}
	return a.browser.OpenExternal(url)
}

// BrowserHistory returns recent visits.
func (a *App) BrowserHistory(limit int) []browser.HistoryEntry {
	if a.browser == nil {
		return nil
	}
	return a.browser.History(limit)
}

// BrowserSnapshot returns a compact page summary for agents and tools.
func (a *App) BrowserSnapshot(tabID string, maxNodes, maxText int) (browser.SnapshotResult, error) {
	if a.browser == nil {
		return browser.SnapshotResult{}, errBrowserNotReady()
	}
	out, err := a.browser.Snapshot(tabID, maxNodes, maxText)
	if err != nil {
		return browser.SnapshotResult{}, err
	}
	a.emit("browser:changed", nil)
	return out, nil
}

// BrowserAct runs a page interaction (click, type, press, scroll, select).
func (a *App) BrowserAct(tabID string, req browser.ActRequest) (map[string]any, error) {
	if a.browser == nil {
		return nil, errBrowserNotReady()
	}
	raw, err := a.browser.Act(tabID, req)
	if err != nil {
		return nil, err
	}
	out := map[string]any{}
	if len(raw) > 0 && string(raw) != "null" {
		_ = json.Unmarshal(raw, &out)
	}
	if len(out) == 0 {
		out["ok"] = true
	}
	return out, nil
}

// BrowserAnnotate draws or clears a labeled mark on the page.
func (a *App) BrowserAnnotate(tabID string, req browser.AnnotateRequest) (browser.AnnotationView, error) {
	if a.browser == nil {
		return browser.AnnotationView{}, errBrowserNotReady()
	}
	view, err := a.browser.Annotate(tabID, req)
	if err != nil {
		return browser.AnnotationView{}, err
	}
	a.emit("browser:changed", nil)
	return view, nil
}

// BrowserAnnotations lists stored marks for a tab.
func (a *App) BrowserAnnotations(tabID string) []browser.AnnotationView {
	if a.browser == nil {
		return nil
	}
	return a.browser.Annotations(tabID)
}

func errBrowserNotReady() error {
	return &browserError{msg: "Browser is not ready."}
}

type browserError struct{ msg string }

func (e *browserError) Error() string { return e.msg }
