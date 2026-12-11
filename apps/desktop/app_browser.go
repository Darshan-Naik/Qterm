package main

import (
	"qterm/internal/browser"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) startBrowser() {
	if a.store == nil {
		return
	}
	hist := browser.NewHistory(a.store.DataDir())
	a.browser = browser.NewManager(hist, func(url string) error {
		if a.ctx == nil {
			return &browserError{msg: "App is not ready."}
		}
		runtime.BrowserOpenURL(a.ctx, url)
		return nil
	})
}

// BrowserOpen opens a URL in the system browser and tracks a tab.
func (a *App) BrowserOpen(projectID, url string, focus bool) (browser.Tab, error) {
	if a.browser == nil {
		a.startBrowser()
	}
	tab, err := a.browser.Open(projectID, url, focus)
	if err != nil {
		return browser.Tab{}, err
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "browser:changed", nil)
		if focus {
			runtime.EventsEmit(a.ctx, "browser:open-panel", map[string]any{
				"projectId": projectID, "tabId": tab.ID,
			})
		}
	}
	return tab, nil
}

// BrowserNavigate updates a tab URL and opens it.
func (a *App) BrowserNavigate(tabID, url string) (browser.Tab, error) {
	if a.browser == nil {
		return browser.Tab{}, errBrowserNotReady()
	}
	tab, err := a.browser.Navigate(tabID, url)
	if err != nil {
		return browser.Tab{}, err
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "browser:changed", nil)
	}
	return tab, nil
}

// BrowserClose removes a tracked tab.
func (a *App) BrowserClose(tabID string) error {
	if a.browser == nil {
		return errBrowserNotReady()
	}
	if err := a.browser.Close(tabID); err != nil {
		return err
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "browser:changed", nil)
	}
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

// BrowserFocus selects a tab in the panel.
func (a *App) BrowserFocus(tabID string) error {
	if a.browser == nil {
		return errBrowserNotReady()
	}
	if err := a.browser.Focus(tabID); err != nil {
		return err
	}
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "browser:changed", nil)
	}
	return nil
}

// BrowserHistory returns recent visits.
func (a *App) BrowserHistory(limit int) []browser.HistoryEntry {
	if a.browser == nil {
		return nil
	}
	return a.browser.History(limit)
}

func errBrowserNotReady() error {
	return &browserError{msg: "Browser is not ready."}
}

type browserError struct{ msg string }

func (e *browserError) Error() string { return e.msg }
