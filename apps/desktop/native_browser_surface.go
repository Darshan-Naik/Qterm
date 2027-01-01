//go:build !engine

package main

import (
	"encoding/json"
	"sync"
	"time"

	"qterm/internal/browser"
	"qterm/internal/browser/webkit"
)

// nativeSurface shows tabs as native web views laid over the main window
// (see internal/browser/webkit). It is only attached where webkit.Supported.
type nativeSurface struct {
	app *App
}

var (
	browserHostMu  sync.Mutex
	browserHostSet bool
)

// ensureBrowserHost hands the main window to the native layer once it exists.
func (a *App) ensureBrowserHost() {
	browserHostMu.Lock()
	defer browserHostMu.Unlock()
	if browserHostSet {
		return
	}
	w, ok := a.mainWindow()
	if !ok || w == nil {
		return
	}
	if p := w.NativeWindow(); p != nil {
		webkit.SetHost(p)
		browserHostSet = true
	}
}

func (s *nativeSurface) EnsurePage(tabID, url, ua string) error {
	s.app.ensureBrowserHost()
	webkit.Create(tabID, url, browser.VisibilityScript, ua)
	return nil
}

func (s *nativeSurface) NavigatePage(tabID, url string) error {
	webkit.Load(tabID, url)
	return nil
}

func (s *nativeSurface) Command(tabID string, cmd browser.NavCommand) error {
	switch cmd {
	case browser.NavBack:
		webkit.Run(tabID, webkit.Back)
	case browser.NavForward:
		webkit.Run(tabID, webkit.Forward)
	case browser.NavReload:
		webkit.Run(tabID, webkit.Reload)
	case browser.NavStop:
		webkit.Run(tabID, webkit.Stop)
	case browser.NavHardReload:
		webkit.Run(tabID, webkit.HardReload)
	}
	return nil
}

func (s *nativeSurface) ClosePage(tabID string) error {
	webkit.Destroy(tabID)
	return nil
}

func (s *nativeSurface) Eval(tabID, body string, pageWorld bool, timeout time.Duration) (json.RawMessage, error) {
	return webkit.Eval(tabID, body, pageWorld, timeout)
}

func (s *nativeSurface) Screenshot(tabID, path string, clip *browser.Rect) error {
	var r *webkit.Rect
	if clip != nil {
		r = &webkit.Rect{X: clip.X, Y: clip.Y, W: clip.W, H: clip.H}
	}
	return webkit.Snapshot(tabID, path, r, 10*time.Second)
}

func (s *nativeSurface) ScreenshotAll(tabID, path string) error {
	return webkit.SnapshotAll(tabID, path, 10*time.Second)
}

func (s *nativeSurface) ShowAgent(tabID string, view *browser.AgentView) {
	if view == nil {
		webkit.ShowAgent(tabID, nil)
		return
	}
	webkit.ShowAgent(tabID, view)
}

func (s *nativeSurface) HoldPage(tabID string, held bool) { webkit.Hold(tabID, held) }

func (s *nativeSurface) SizePage(tabID string, width, height int) {
	webkit.Size(tabID, width, height)
}

func (s *nativeSurface) Find(tabID, text string, backwards bool) (bool, error) {
	return webkit.Find(tabID, text, backwards)
}

func (s *nativeSurface) SetZoom(tabID string, zoom float64) error {
	webkit.SetZoom(tabID, zoom)
	return nil
}

func (s *nativeSurface) SetUserAgent(tabID, ua string) error {
	webkit.SetUserAgent(tabID, ua)
	return nil
}

func (s *nativeSurface) PopOut(tabID, title string) error {
	webkit.PopOut(tabID, title)
	return nil
}

func (s *nativeSurface) Dock(tabID string) error {
	webkit.Dock(tabID)
	return nil
}

// logNewsEvery is how often a busy page's log is told of.
const logNewsEvery = 250 * time.Millisecond

// logNews tells of additions to a tab's log, many at once as one.
type logNews struct {
	mu  sync.Mutex
	due map[string]bool
}

func (n *logNews) tell(tabID string, send func()) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.due[tabID] {
		return
	}
	if n.due == nil {
		n.due = map[string]bool{}
	}
	n.due[tabID] = true
	time.AfterFunc(logNewsEvery, func() {
		n.mu.Lock()
		delete(n.due, tabID)
		n.mu.Unlock()
		send()
	})
}

// browserEvents turns native view events into manager updates and UI events.
type browserEvents struct{ app *App }

func (e browserEvents) logged(tabID string) {
	e.app.browserLogs.tell(tabID, func() { e.app.emit("browser:logs", tabID) })
}

func (e browserEvents) State(tabID string, st webkit.State) {
	m := e.app.browser
	if m == nil {
		return
	}
	before, _ := m.Get(tabID)
	tab, changed := m.ApplyState(tabID, browser.PageState{
		URL: st.URL, Title: st.Title, Loading: st.Loading, Progress: st.Progress,
		CanGoBack: st.CanGoBack, CanGoForward: st.CanGoForward, Finished: st.Finished,
	})
	if changed {
		e.app.emit("browser:tab", tab)
	}
	if st.Finished {
		e.app.browserPageSettled(tabID)
	}
	// A new page knows nothing of the notes left on it.
	if (st.Finished || before.URL != tab.URL) && len(m.TabNotes(tabID)) > 0 {
		go func() { _ = m.SyncPins(tabID) }()
	}
}

func (e browserEvents) Message(tabID string, trusted bool, raw string) {
	m := e.app.browser
	if m == nil {
		return
	}
	ev, ok := m.HandlePageMessage(tabID, trusted, raw)
	if !ok {
		return
	}
	switch ev.Kind {
	case "console", "network":
		e.logged(tabID)
	case "meta":
		e.logged(tabID)
		if tab, ok := m.Get(tabID); ok {
			e.app.emit("browser:tab", tab)
		}
	case "pick":
		// The page answers on the thread this is told on.
		go func() {
			m.ReadComponent(tabID, ev.Element)
			e.app.emit("browser:picked", map[string]any{"tabId": tabID, "element": ev.Element})
		}()
	case "pick-cancel":
		e.app.emit("browser:pick-cancel", map[string]any{"tabId": tabID})
	}
}

// OpenWindow: a link asked for a new window; it becomes a tab beside this one.
func (e browserEvents) OpenWindow(tabID, url string) {
	m := e.app.browser
	if m == nil {
		return
	}
	projectID, ok := m.ProjectOf(tabID)
	if !ok {
		return
	}
	if tab, err := m.Open(projectID, url, true); err == nil {
		e.app.emit("browser:changed", nil)
		e.app.emit("browser:open-panel", map[string]any{"projectId": projectID, "tabId": tab.ID})
	}
}

func (e browserEvents) WindowClosed(tabID string) {
	if m := e.app.browser; m != nil && m.MarkDocked(tabID) {
		e.app.emit("browser:changed", nil)
	}
}

func (e browserEvents) LoadFailed(tabID, url, errText string) {
	m := e.app.browser
	if m == nil {
		return
	}
	m.LoadFailed(tabID, url, errText)
	e.logged(tabID)
	if tab, ok := m.Get(tabID); ok {
		e.app.emit("browser:tab", tab)
	}
}

func (e browserEvents) DownloadFinished(tabID, filename, path, errText string) {
	e.app.emit("browser:download", map[string]any{
		"tabId":    tabID,
		"filename": filename,
		"path":     path,
		"error":    errText,
	})
}

// AllowNavigation runs on the main thread: only cheap checks here.
func (e browserEvents) AllowNavigation(tabID, url string, mainFrame bool) int {
	m := e.app.browser
	if m == nil {
		return webkit.Block
	}
	if browser.AllowedPage(url, mainFrame) {
		return webkit.Allow
	}
	if mainFrame && browser.ExternalScheme(url) {
		go func() { _ = e.app.openSystemURL(url) }()
		return webkit.Block
	}
	go func() {
		m.AddConsole(tabID, "error", "Blocked navigation to "+url, "")
		e.logged(tabID)
	}()
	return webkit.Block
}

// ToggleDevTools toggles Web Inspector for the main app window.
func (a *App) ToggleDevTools() {
	if w, ok := a.mainWindow(); ok && w != nil {
		webkit.ToggleAppDevTools(w.NativeWindow())
	}
}
