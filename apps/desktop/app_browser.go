package main

import (
	"strings"

	"qterm/internal/browser"
	"qterm/internal/browser/webkit"
	"qterm/internal/config"
)

func (a *App) startBrowser() {
	if a.store == nil {
		return
	}
	hist := browser.NewHistory(a.store.DataDir())
	a.browser = browser.NewManager(hist, a.openSystemURL)
	a.browser.SetRoots(a.projectRoots)
	if webkit.Supported() {
		webkit.SetHandler(browserEvents{app: a})
		a.browser.SetSurface(&nativeSurface{app: a})
	}
}

func (a *App) openSystemURL(url string) error {
	if a.app == nil {
		return &browserError{msg: "App is not ready."}
	}
	return a.app.Browser.OpenURL(url)
}

// projectRoots are the folders a tab may show local files from.
func (a *App) projectRoots() []string {
	if a.store == nil {
		return nil
	}
	projects := a.store.Get().Projects
	out := make([]string, 0, len(projects))
	for _, p := range projects {
		if strings.TrimSpace(p.Path) != "" {
			out = append(out, p.Path)
		}
	}
	return out
}

func (a *App) browserManager() (*browser.Manager, error) {
	if a.browser == nil {
		return nil, errBrowserNotReady()
	}
	return a.browser, nil
}

// BrowserSupported reports whether pages show inside the app (macOS).
func (a *App) BrowserSupported() bool {
	return a.browser != nil && a.browser.HasSurface()
}

// BrowserOpen opens a URL (or search) in a new tab of a project.
func (a *App) BrowserOpen(projectID, input string, focus bool) (browser.Tab, error) {
	m, err := a.browserManager()
	if err != nil {
		return browser.Tab{}, err
	}
	tab, err := m.Open(projectID, input, focus)
	if err != nil {
		return browser.Tab{}, err
	}
	a.emit("browser:changed", nil)
	if focus {
		a.emit("browser:open-panel", map[string]any{"projectId": projectID, "tabId": tab.ID})
	}
	return tab, nil
}

// BrowserNavigate loads a URL (or search) in a tab.
func (a *App) BrowserNavigate(tabID, input string) (browser.Tab, error) {
	m, err := a.browserManager()
	if err != nil {
		return browser.Tab{}, err
	}
	tab, err := m.Navigate(tabID, input)
	if err != nil {
		return browser.Tab{}, err
	}
	a.emit("browser:tab", tab)
	return tab, nil
}

// BrowserCommand runs back, forward, reload, stop or hard-reload on a tab.
func (a *App) BrowserCommand(tabID, command string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	cmd, ok := browser.ParseNavCommand(command)
	if !ok {
		return &browserError{msg: "Unknown browser command."}
	}
	_, err = m.Command(tabID, cmd)
	return err
}

// BrowserReload reloads a tab.
func (a *App) BrowserReload(tabID string) error {
	return a.BrowserCommand(tabID, string(browser.NavReload))
}

// BrowserClose closes a tab and its page.
func (a *App) BrowserClose(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	if err := m.Close(tabID); err != nil {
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

// BrowserFocus selects a tab in its project's panel.
func (a *App) BrowserFocus(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	if err := m.Focus(tabID); err != nil {
		return err
	}
	a.emit("browser:changed", nil)
	return nil
}

// BrowserShowView lays a tab's page over the panel rectangle (x, y, w, h in
// the app page's CSS pixels; vw, vh its viewport) and hides the other tabs.
// The panel calls it at most once per frame, and only when something moved.
func (a *App) BrowserShowView(tabID string, x, y, w, h, vw, vh float64) {
	if a.browser == nil || !a.browser.HasSurface() {
		return
	}
	a.ensureBrowserHost()
	webkit.Show(tabID, webkit.Rect{X: x, Y: y, W: w, H: h, ViewportW: vw, ViewportH: vh})
}

// BrowserHideView hides one tab's page (the panel closed, or something
// covers it).
func (a *App) BrowserHideView(tabID string) {
	if a.browser == nil || !a.browser.HasSurface() {
		return
	}
	webkit.Hide(tabID)
}

// BrowserHideAllViews hides every docked page.
func (a *App) BrowserHideAllViews() {
	if a.browser == nil || !a.browser.HasSurface() {
		return
	}
	webkit.HideAll()
}

// BrowserFind highlights the next (or previous) match in a tab's page.
func (a *App) BrowserFind(tabID, text string, backwards bool) (bool, error) {
	m, err := a.browserManager()
	if err != nil {
		return false, err
	}
	return m.Find(tabID, text, backwards)
}

// BrowserSetZoom sets a tab's page zoom (1 is 100%) and returns what was applied.
func (a *App) BrowserSetZoom(tabID string, zoom float64) (float64, error) {
	m, err := a.browserManager()
	if err != nil {
		return 0, err
	}
	z, err := m.SetZoom(tabID, zoom)
	if err != nil {
		return 0, err
	}
	a.emitTab(tabID)
	return z, nil
}

// BrowserSetDevice sizes a tab as a device id, "WIDTHxHEIGHT", or "desktop".
func (a *App) BrowserSetDevice(tabID, device string) (*browser.Device, error) {
	m, err := a.browserManager()
	if err != nil {
		return nil, err
	}
	d, err := m.SetDevice(tabID, device)
	if err != nil {
		return nil, err
	}
	a.emitTab(tabID)
	return d, nil
}

// BrowserDevices lists the device presets.
func (a *App) BrowserDevices() []browser.Device {
	return append([]browser.Device(nil), browser.Devices...)
}

// BrowserPopOut moves a tab's live page into its own window.
func (a *App) BrowserPopOut(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	if err := m.PopOut(tabID); err != nil {
		return err
	}
	a.emitTab(tabID)
	return nil
}

// BrowserDock brings a popped-out tab back into the panel.
func (a *App) BrowserDock(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	return m.Dock(tabID)
}

// BrowserStartPick lets the user pick an element on a tab's page.
func (a *App) BrowserStartPick(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	return m.StartPick(tabID)
}

// BrowserStopPick ends pick mode.
func (a *App) BrowserStopPick(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	return m.StopPick(tabID)
}

// BrowserAddNote stores the user's comment on a picked element.
func (a *App) BrowserAddNote(tabID, comment string, element browser.NoteElement) (browser.Note, error) {
	m, err := a.browserManager()
	if err != nil {
		return browser.Note{}, err
	}
	note, err := m.AddNote(tabID, comment, element)
	if err != nil {
		return browser.Note{}, err
	}
	_ = m.StopPick(tabID)
	a.emit("browser:notes", map[string]any{"tabId": tabID})
	// A picture of the element helps an agent read the note; best effort.
	go func() {
		path, err := m.Screenshot(tabID, browser.ScreenshotOptions{Selector: element.Selector})
		if err == nil {
			m.SetNoteScreenshot(tabID, note.ID, path)
		}
	}()
	return note, nil
}

// BrowserRemoveNote deletes a note ("" clears every note on the tab).
func (a *App) BrowserRemoveNote(tabID, noteID string) {
	if a.browser == nil {
		return
	}
	a.browser.RemoveNote(tabID, noteID)
	a.emit("browser:notes", map[string]any{"tabId": tabID})
}

// BrowserNotes lists the notes on a tab.
func (a *App) BrowserNotes(tabID string) []browser.Note {
	if a.browser == nil {
		return nil
	}
	return a.browser.Notes(tabID)
}

// BrowserOpenExternal opens a URL in the system browser.
func (a *App) BrowserOpenExternal(url string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	return m.OpenExternal(url)
}

// BrowserHistory returns recent visits, newest first.
func (a *App) BrowserHistory(limit int) []browser.HistoryEntry {
	if a.browser == nil {
		return nil
	}
	return a.browser.History(limit)
}

// GetOpenLinksInApp reports whether web links open in the built-in browser.
func (a *App) GetOpenLinksInApp() bool {
	if a.store == nil {
		return true
	}
	return config.OpenLinksInAppEnabled(a.store.Get())
}

// SetOpenLinksInApp saves the links setting.
func (a *App) SetOpenLinksInApp(on bool) error {
	if a.store == nil {
		return errBrowserNotReady()
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.OpenLinksInApp = boolPtr(on)
	})
}

func (a *App) emitTab(tabID string) {
	if a.browser == nil {
		return
	}
	if tab, ok := a.browser.Get(tabID); ok {
		a.emit("browser:tab", tab)
	}
}

func errBrowserNotReady() error {
	return &browserError{msg: "Browser is not ready."}
}

type browserError struct{ msg string }

func (e *browserError) Error() string { return e.msg }
