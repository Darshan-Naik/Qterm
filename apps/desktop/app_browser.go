package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"qterm/internal/browser"
	"qterm/internal/browser/webkit"
	"qterm/internal/config"
	"qterm/internal/project"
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
	a.browserHist = hist
	a.browser = browser.NewManager(hist, a.openSystemURL)
	a.browser.EnablePersistence(a.store.DataDir())
	a.browser.SetAgentLook(a.browserAgentState)
	a.browser.OnAgent(a.emitTab)
	a.browserExt = browser.NewExtensionManager(a.store.DataDir())
	if webkit.Supported() {
		webkit.SetHandler(browserEvents{app: a})
		a.startBrowserPasswords()
		a.startBrowserPermissions()
		a.browser.SetSurface(&nativeSurface{app: a})
		go a.browserExt.Init()
	}
	_ = a.browser.Restore()
	a.pruneOrphanBrowserTabs()
}

const browserPanelTabPrefix = "qterm-browser:"

func parseBrowserPanelTabID(raw string) (string, bool) {
	if !strings.HasPrefix(raw, browserPanelTabPrefix) {
		return "", false
	}
	q, err := url.ParseQuery(strings.TrimPrefix(raw, browserPanelTabPrefix))
	if err != nil {
		return "", false
	}
	id := strings.TrimSpace(q.Get("tabId"))
	return id, id != ""
}

func collectBrowserTabIDsFromLayout(node config.SplitNode, out map[string]bool) {
	if node.Type == "leaf" {
		if id, ok := parseBrowserPanelTabID(node.SessionID); ok {
			out[id] = true
		}
		for _, t := range node.Tabs {
			if id, ok := parseBrowserPanelTabID(t); ok {
				out[id] = true
			}
		}
		return
	}
	for _, child := range node.Children {
		collectBrowserTabIDsFromLayout(child, out)
	}
}

func collectBrowserTabIDsFromLayouts(layouts config.LayoutStore) map[string]bool {
	out := make(map[string]bool)
	for _, layout := range layouts {
		collectBrowserTabIDsFromLayout(layout, out)
	}
	return out
}

func (a *App) pruneOrphanBrowserTabs() {
	if a.browser == nil || a.store == nil {
		return
	}
	cfg := a.store.Get()
	validProjects := map[string]bool{project.HomeID: true}
	for _, p := range cfg.Projects {
		if p.ID != "" {
			validProjects[p.ID] = true
		}
	}
	referenced := collectBrowserTabIDsFromLayouts(cfg.Layouts)
	a.relaunchMu.Lock()
	restartRaw := a.relaunched.Tabs
	a.relaunchMu.Unlock()
	if len(restartRaw) > 0 {
		var kept struct {
			SplitTree *config.SplitNode `json:"splitTree"`
		}
		if json.Unmarshal(restartRaw, &kept) == nil && kept.SplitTree != nil {
			collectBrowserTabIDsFromLayout(*kept.SplitTree, referenced)
		}
	}
	a.browser.Prune(func(t browser.Tab) bool {
		if !validProjects[normProjectID(t.ProjectID)] {
			return false
		}
		return referenced[t.ID]
	})
}

func (a *App) closeBrowserTabsRemovedWithLayout(removed config.SplitNode) {
	if a.browser == nil || a.store == nil || removed.Type == "" {
		return
	}
	candidates := make(map[string]bool)
	collectBrowserTabIDsFromLayout(removed, candidates)
	if len(candidates) == 0 {
		return
	}
	stillShown := collectBrowserTabIDsFromLayouts(a.store.Get().Layouts)
	for id := range candidates {
		if !stillShown[id] {
			_ = a.BrowserClose(id)
		}
	}
}

func (a *App) openSystemURL(url string) error {
	if a.app == nil {
		return &browserError{msg: "App is not ready."}
	}
	return a.app.Browser.OpenURL(url)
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
	a.browserTabGone(tabID)
	a.emit("browser:changed", nil)
	a.emit("browser:tab-closed", tabID)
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
// the app page's CSS pixels; vw, vh its viewport) and hides any other tab
// currently shown in the same pane.
// The panel calls it at most once per frame, and only when something moved.
func (a *App) BrowserShowView(tabID, paneID string, x, y, w, h, vw, vh float64) {
	if a.browser == nil || !a.browser.HasSurface() {
		return
	}
	if err := a.browser.EnsurePage(tabID); err != nil {
		return
	}
	a.ensureBrowserHost()
	webkit.Show(tabID, paneID, webkit.Rect{X: x, Y: y, W: w, H: h, ViewportW: vw, ViewportH: vh})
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

// BrowserOpenDevTools toggles Web Inspector for a built-in browser tab.
func (a *App) BrowserOpenDevTools(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	if err := m.EnsurePage(tabID); err != nil {
		return err
	}
	webkit.OpenDevTools(tabID)
	return nil
}

// ToggleDevTools toggles Web Inspector for the main app window.
func (a *App) ToggleDevTools() {
	if w, ok := a.mainWindow(); ok && w != nil {
		webkit.ToggleAppDevTools(w.NativeWindow())
	}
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

// BrowserSnapshotDataURL captures the current visible viewport of a tab as a
// PNG data URL so menus, dialogs, and drawing overlays never reveal a blank
// surface when the native view steps aside.
func (a *App) BrowserSnapshotDataURL(tabID string) (string, error) {
	m, err := a.browserManager()
	if err != nil {
		return "", err
	}
	if err := m.EnsurePage(tabID); err != nil {
		return "", err
	}
	tmp, err := os.CreateTemp("", "qterm-browser-snap-*.png")
	if err != nil {
		return "", err
	}
	path := tmp.Name()
	_ = tmp.Close()
	defer os.Remove(path)
	if err := webkit.Snapshot(tabID, path, nil, 4*time.Second); err != nil {
		return "", err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data), nil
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
	a.browserNotesChanged(note.ProjectID)
	// A picture of the element helps an agent read the note; best effort.
	go func() {
		path, err := m.Screenshot(tabID, browser.ScreenshotOptions{Selector: element.Selector})
		if err == nil {
			m.SetNoteScreenshot(note.ID, path)
			a.browserNotesChanged(note.ProjectID)
		}
		_ = m.SyncPins(tabID)
	}()
	return note, nil
}

// BrowserAddSketchNote saves a marked-up PNG screenshot as an annotation on a tab.
func (a *App) BrowserAddSketchNote(tabID, comment, imageBase64 string) (browser.Note, error) {
	m, err := a.browserManager()
	if err != nil {
		return browser.Note{}, err
	}
	raw := strings.TrimSpace(imageBase64)
	if idx := strings.Index(raw, ","); strings.HasPrefix(raw, "data:") && idx >= 0 {
		raw = raw[idx+1:]
	}
	if raw == "" {
		return browser.Note{}, &browserError{msg: "Missing marked screenshot."}
	}
	pngBytes, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(pngBytes) == 0 {
		return browser.Note{}, fmt.Errorf("Invalid screenshot image.")
	}
	if len(pngBytes) > 25*1024*1024 {
		return browser.Note{}, &browserError{msg: "Marked screenshot is too large."}
	}
	path, err := m.SaveSketchImage(tabID, pngBytes)
	if err != nil {
		return browser.Note{}, err
	}
	note, err := m.AddSketchNote(tabID, comment, path)
	if err != nil {
		return browser.Note{}, err
	}
	_ = m.StopPick(tabID)
	a.browserNotesChanged(note.ProjectID)
	go func() { _ = m.SyncPins(tabID) }()
	return note, nil
}

// BrowserReadNoteImages returns base64-encoded PNG data for a project's notes
// that have a saved screenshot inside the browser screenshot directory.
func (a *App) BrowserReadNoteImages(projectID string, noteIDs []string) (map[string]string, error) {
	m, err := a.browserManager()
	if err != nil {
		return nil, err
	}
	want := make(map[string]struct{}, len(noteIDs))
	for _, id := range noteIDs {
		want[id] = struct{}{}
	}
	root := filepath.Clean(browser.ScreenshotDir()) + string(filepath.Separator)
	out := make(map[string]string)
	for _, note := range m.Notes(normProjectID(projectID)) {
		if len(want) > 0 {
			if _, ok := want[note.ID]; !ok {
				continue
			}
		}
		p := strings.TrimSpace(note.ScreenshotPath)
		if p == "" {
			continue
		}
		clean := filepath.Clean(p)
		if !strings.HasPrefix(clean, root) {
			continue
		}
		data, err := os.ReadFile(clean)
		if err != nil || len(data) == 0 {
			continue
		}
		out[note.ID] = base64.StdEncoding.EncodeToString(data)
	}
	return out, nil
}

// BrowserRemoveNotes deletes notes from a project's queue: the ones named, or
// every one when none are.
func (a *App) BrowserRemoveNotes(projectID string, noteIDs []string) {
	if a.browser == nil {
		return
	}
	projectID = normProjectID(projectID)
	a.browser.RemoveNotes(projectID, noteIDs...)
	a.browserNotesChanged(projectID)
	go func() {
		for _, tab := range a.browser.List(nil) {
			if browser.SameProject(tab.ProjectID, projectID) {
				_ = a.browser.SyncPins(tab.ID)
			}
		}
	}()
}

// BrowserNotes lists a project's unsent notes, whichever tab they were left in.
func (a *App) BrowserNotes(projectID string) []browser.Note {
	if a.browser == nil {
		return nil
	}
	return a.browser.Notes(normProjectID(projectID))
}

func (a *App) browserNotesChanged(projectID string) {
	a.emit("browser:notes", map[string]any{"projectId": normProjectID(projectID)})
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

// BrowserDeleteHistory removes entries matching rawURL from persistent history.
func (a *App) BrowserDeleteHistory(rawURL string) error {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return nil
	}
	deleted := false
	if a.browser != nil {
		deleted = a.browser.DeleteHistory(rawURL)
	} else if a.browserHist != nil {
		deleted = a.browserHist.Delete(rawURL)
	}
	if deleted {
		a.emit("browser:changed", nil)
	}
	return nil
}

// BrowserClearSiteData clears the cookies, storage and caches of the site a
// tab is on.
func (a *App) BrowserClearSiteData(tabID string) error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	tab, ok := m.Get(tabID)
	if !ok {
		return &browserError{msg: "Browser tab not found."}
	}
	host := extractBrowserHost(tab.URL)
	if host == "" {
		return &browserError{msg: "This page has no site data."}
	}
	var firstErr error
	if webkit.Supported() {
		if err := webkit.ClearSiteData(host, 10*time.Second); err != nil {
			firstErr = err
		}
	}
	a.clearOpenPages(m, func(pageHost string) bool { return hostMatches(pageHost, host) })
	return firstErr
}

// BrowserClearAllData clears the cookies, storage and caches of every site, and
// the history. Saved passwords and extensions stay.
func (a *App) BrowserClearAllData() error {
	m, err := a.browserManager()
	if err != nil {
		return err
	}
	if webkit.Supported() {
		err = webkit.ClearSiteData("", 20*time.Second)
	}
	a.clearOpenPages(m, func(string) bool { return true })
	a.browserHist.Clear()
	a.emit("browser:changed", nil)
	return err
}

// clearOpenPages empties the storage of the open pages whose host matches, as
// far as they let it: what a live page holds would otherwise be written back.
func (a *App) clearOpenPages(m *browser.Manager, matches func(host string) bool) {
	if !m.HasSurface() {
		return
	}
	const clearJS = `
		try { localStorage.clear(); } catch {}
		try { sessionStorage.clear(); } catch {}
		try {
			if (typeof caches !== 'undefined') {
				const keys = await caches.keys();
				await Promise.all(keys.map((k) => caches.delete(k)));
			}
		} catch {}
		try {
			document.cookie.split(';').forEach((c) => {
				const eq = c.indexOf('=');
				const name = (eq > -1 ? c.slice(0, eq) : c).trim();
				if (name) document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
			});
		} catch {}
		return true;
	`
	for _, tab := range m.List(nil) {
		if !m.IsPageCreated(tab.ID) || !matches(extractBrowserHost(tab.URL)) {
			continue
		}
		_, _ = webkit.Eval(tab.ID, clearJS, true, 2*time.Second)
	}
}

// BrowserGetNetworkLog returns the captured fetch/XHR entries for a tab.
func (a *App) BrowserGetNetworkLog(tabID string) []browser.NetworkEntry {
	if a.browser == nil {
		return []browser.NetworkEntry{}
	}
	entries, err := a.browser.Network(strings.TrimSpace(tabID), browser.NetworkQuery{})
	if err != nil || entries == nil {
		return []browser.NetworkEntry{}
	}
	return entries
}

// BrowserGetNetworkRequest returns one request of a tab in full.
func (a *App) BrowserGetNetworkRequest(tabID, requestID string) (browser.NetworkDetail, error) {
	m, err := a.browserManager()
	if err != nil {
		return browser.NetworkDetail{}, err
	}
	return m.NetworkDetail(strings.TrimSpace(tabID), requestID)
}

// BrowserGetConsoleLog returns the captured console entries for a tab.
func (a *App) BrowserGetConsoleLog(tabID string) []browser.ConsoleEntry {
	if a.browser == nil {
		return []browser.ConsoleEntry{}
	}
	entries, err := a.browser.Console(strings.TrimSpace(tabID), false)
	if err != nil || entries == nil {
		return []browser.ConsoleEntry{}
	}
	return entries
}

// BrowserClearLogs empties one of a tab's logs, "console" or "network".
func (a *App) BrowserClearLogs(tabID, log string) {
	if a.browser == nil {
		return
	}
	a.browser.ClearLog(strings.TrimSpace(tabID), log)
}

func extractBrowserHost(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return strings.ToLower(strings.TrimPrefix(u.Hostname(), "."))
}

func hostMatches(candidate, target string) bool {
	if candidate == "" || target == "" {
		return false
	}
	return candidate == target || strings.HasSuffix(candidate, "."+target) || strings.HasSuffix(target, "."+candidate)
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
	return a.updateSetting(func(cfg *config.AppConfig) {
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
