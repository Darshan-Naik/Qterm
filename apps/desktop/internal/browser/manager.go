package browser

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Tab is one tracked browser page. Agents and the panel share this list.
type Tab struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	URL       string `json:"url"`
	Title     string `json:"title"`
	OpenedAt  int64  `json:"openedAt"`
	UpdatedAt int64  `json:"updatedAt"`
	// Focused is the tab selected in its project's panel.
	Focused bool `json:"focused"`
	// InApp is true when the page is shown in the built-in browser (false
	// when it went to the system browser instead).
	InApp        bool    `json:"inApp"`
	Loading      bool    `json:"loading"`
	Progress     float64 `json:"progress"`
	CanGoBack    bool    `json:"canGoBack"`
	CanGoForward bool    `json:"canGoForward"`
	Favicon      string  `json:"favicon,omitempty"`
	// Device is the screen the page is sized to; nil is the full panel.
	Device *Device `json:"device,omitempty"`
	// Zoom is the page zoom, 1 for 100%.
	Zoom float64 `json:"zoom"`
	// PoppedOut means the page lives in its own window.
	PoppedOut bool `json:"poppedOut"`
	// Error is why the last load failed, and FailedURL what it was of. Both go
	// as the next one begins.
	Error     string `json:"error,omitempty"`
	FailedURL string `json:"failedUrl,omitempty"`
	// Agent means one is at work in the tab.
	Agent bool `json:"agent,omitempty"`
}

// PageState is a tab's live page state as reported by its view.
type PageState struct {
	URL          string
	Title        string
	Loading      bool
	Progress     float64
	CanGoBack    bool
	CanGoForward bool
	Finished     bool
}

const (
	defaultLoadTimeout = 15 * time.Second
	minZoom            = 0.3
	maxZoom            = 3

	// The size of a page that isn't on screen yet.
	defaultPageWidth  = 1280
	defaultPageHeight = 800
)

type pageInit struct {
	done chan struct{}
	err  error
}

// Manager tracks tabs, their logs and notes, and history.
type Manager struct {
	mu       sync.Mutex
	tabs     map[string]*Tab
	order    []string
	created  map[string]bool
	creating map[string]*pageInit
	marks    map[string][]AnnotationView
	notes    []Note
	logs     map[string]*tabLogs
	loads    map[string]chan struct{}
	surface  Surface
	external OpenExternalFunc
	hist     *History
	presence *presence
	holds    *holds
	// agentNews is told as an agent comes to a tab or leaves it.
	agentNews func(tabID string)
	// told is what each agent was last told of a tab's visibility, by tab.
	told map[string]map[string]pageVisibility
	// Open tab persistence across restarts.
	tabsWriteMu sync.Mutex
	tabsPath    string
	tabsSaveT   *time.Timer
}

// NewManager creates an empty tab registry.
func NewManager(hist *History, external OpenExternalFunc) *Manager {
	m := &Manager{
		tabs:     make(map[string]*Tab),
		created:  make(map[string]bool),
		creating: make(map[string]*pageInit),
		marks:    make(map[string][]AnnotationView),
		logs:     make(map[string]*tabLogs),
		loads:    make(map[string]chan struct{}),
		told:     make(map[string]map[string]pageVisibility),
		external: external,
		hist:     hist,
	}
	m.presence = newPresence(presenceIdle, m.drawAgent)
	m.holds = newHolds(func(string) AgentState { return AgentState{Up: true} }, m.holdPage)
	return m
}

// SetSurface attaches the native view driver. Without one, pages open in
// the system browser.
func (m *Manager) SetSurface(surface Surface) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.surface = surface
}

// HasSurface reports whether pages show in the app.
func (m *Manager) HasSurface() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.surface != nil
}

func errNoTab(tabID string) error {
	return fmt.Errorf("No browser tab %q. Use browser_list_tabs to see the open ones.", tabID)
}

// Open creates a tab for what the user or an agent typed and loads it.
func (m *Manager) Open(projectID, input string, focus bool) (Tab, error) {
	u, err := NormalizeURL(ResolveInput(input))
	if err != nil {
		return Tab{}, err
	}
	now := time.Now().UnixMilli()
	tab := &Tab{
		ID:        uuid.NewString(),
		ProjectID: projectID,
		URL:       u,
		OpenedAt:  now,
		UpdatedAt: now,
		InApp:     true,
		Loading:   u != BlankURL,
		Zoom:      1,
	}
	m.mu.Lock()
	surface := m.surface
	hasFocus := false
	for _, t := range m.tabs {
		if t.ProjectID == projectID && t.Focused {
			hasFocus = true
		}
	}
	// The first tab in a project is its selected one either way.
	if focus || !hasFocus {
		for _, t := range m.tabs {
			if t.ProjectID == projectID {
				t.Focused = false
			}
		}
		tab.Focused = true
	}
	if surface == nil {
		tab.InApp = false
		tab.Loading = false
	}
	m.tabs[tab.ID] = tab
	m.order = append(m.order, tab.ID)
	m.scheduleTabsSaveLocked()
	out := *tab
	m.mu.Unlock()

	if surface != nil {
		if _, err := m.ensurePage(out.ID); err != nil {
			m.forget(out.ID)
			return Tab{}, err
		}
	} else if m.external != nil && u != BlankURL {
		if err := m.external(u); err != nil {
			m.forget(out.ID)
			return Tab{}, fmt.Errorf("Couldn't open that page: %w", err)
		}
	}
	return out, nil
}

// Navigate loads what the user or an agent typed in an existing tab.
func (m *Manager) Navigate(tabID, input string) (Tab, error) {
	u, err := NormalizeURL(ResolveInput(input))
	if err != nil {
		return Tab{}, err
	}
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return Tab{}, errNoTab(tabID)
	}
	tab.URL = u
	tab.UpdatedAt = time.Now().UnixMilli()
	tab.Error, tab.FailedURL = "", ""
	surface := m.surface
	wasCreated := m.created[tabID] || m.creating[tabID] != nil
	if surface != nil {
		tab.Loading = true
		m.resetLoadLocked(tabID)
	}
	m.scheduleTabsSaveLocked()
	out := *tab
	m.mu.Unlock()

	if surface != nil {
		surf, err := m.ensurePage(tabID)
		if err != nil {
			return Tab{}, err
		}
		if wasCreated {
			if err := surf.NavigatePage(tabID, u); err != nil {
				return Tab{}, fmt.Errorf("Couldn't open that page: %w", err)
			}
		}
	} else if m.external != nil {
		if err := m.external(u); err != nil {
			return Tab{}, fmt.Errorf("Couldn't open that page: %w", err)
		}
	}
	return out, nil
}

// Command goes back, forward, reloads or stops a tab.
func (m *Manager) Command(tabID string, cmd NavCommand) (Tab, error) {
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return Tab{}, errNoTab(tabID)
	}
	if m.surface == nil {
		m.mu.Unlock()
		return Tab{}, fmt.Errorf("The built-in browser is not available.")
	}
	switch cmd {
	case NavBack:
		if !tab.CanGoBack {
			m.mu.Unlock()
			return Tab{}, fmt.Errorf("Nothing to go back to.")
		}
	case NavForward:
		if !tab.CanGoForward {
			m.mu.Unlock()
			return Tab{}, fmt.Errorf("Nothing to go forward to.")
		}
	}
	if cmd != NavStop {
		tab.Error, tab.FailedURL = "", ""
		m.resetLoadLocked(tabID)
	}
	out := *tab
	m.mu.Unlock()
	surface, err := m.ensurePage(tabID)
	if err != nil {
		return Tab{}, err
	}
	return out, surface.Command(tabID, cmd)
}

func (m *Manager) resetLoadLocked(tabID string) {
	if ch := m.loads[tabID]; ch != nil {
		close(ch)
	}
	m.loads[tabID] = make(chan struct{})
}

// WaitLoad blocks until the tab's current navigation finishes or timeout.
// It returns the tab and whether the page finished loading.
func (m *Manager) WaitLoad(tabID string, timeout time.Duration) (Tab, bool) {
	if timeout <= 0 {
		timeout = defaultLoadTimeout
	}
	m.mu.Lock()
	ch := m.loads[tabID]
	m.mu.Unlock()
	done := true
	if ch != nil {
		timer := time.NewTimer(timeout)
		select {
		case <-ch:
		case <-timer.C:
			done = false
		}
		timer.Stop()
	}
	t, _ := m.Get(tabID)
	return t, done && !t.Loading
}

// ApplyState records what a tab's view reported. It returns the updated tab
// and whether anything the panel shows changed.
func (m *Manager) ApplyState(tabID string, st PageState) (Tab, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return Tab{}, false
	}
	before := *tab
	if st.URL != "" {
		tab.URL = st.URL
	}
	tab.Title = st.Title
	tab.Loading = st.Loading && !st.Finished
	tab.Progress = st.Progress
	tab.CanGoBack = st.CanGoBack
	tab.CanGoForward = st.CanGoForward
	if before.URL != tab.URL {
		tab.Favicon = ""
		// Agent marks belong to the page they were drawn on.
		delete(m.marks, tabID)
	}
	if tab.Loading && m.loads[tabID] == nil {
		// A page that went somewhere by itself: a link, a submitted form.
		m.loads[tabID] = make(chan struct{})
	}
	if tab.Loading && !before.Loading {
		tab.Error, tab.FailedURL = "", ""
	}
	if st.Finished {
		if ch := m.loads[tabID]; ch != nil {
			close(ch)
			delete(m.loads, tabID)
		}
		if m.hist != nil && strings.HasPrefix(tab.URL, "http") {
			m.hist.RecordVisit(tab.URL, tab.Title)
		}
	}
	changed := before.URL != tab.URL || before.Error != tab.Error || before.Title != tab.Title || before.Loading != tab.Loading ||
		before.CanGoBack != tab.CanGoBack || before.CanGoForward != tab.CanGoForward ||
		math.Abs(before.Progress-tab.Progress) >= 0.1
	if changed {
		tab.UpdatedAt = time.Now().UnixMilli()
		if before.URL != tab.URL || before.Title != tab.Title {
			m.scheduleTabsSaveLocked()
		}
	}
	return *tab, changed
}

// LoadFailed records a page that didn't load.
func (m *Manager) LoadFailed(tabID, url, errText string) {
	m.mu.Lock()
	if t, ok := m.tabs[tabID]; ok {
		t.Error, t.FailedURL = errText, url
	}
	m.mu.Unlock()
	m.AddConsole(tabID, "error", "Failed to load "+url+": "+errText, "")
}

// OpenExternal opens the URL in the system browser without changing in-app state.
func (m *Manager) OpenExternal(rawURL string) error {
	u, err := NormalizeURL(rawURL)
	if err != nil {
		return err
	}
	if m.external == nil {
		return fmt.Errorf("No system browser opener.")
	}
	return m.external(u)
}

// Close removes a tab and its view.
func (m *Manager) Close(tabID string) error {
	m.mu.Lock()
	surface := m.surface
	m.mu.Unlock()
	existed, hadPage := m.forget(tabID)
	if !existed {
		return errNoTab(tabID)
	}
	if surface != nil && hadPage {
		_ = surface.ClosePage(tabID)
	}
	return nil
}

// Forget drops a tab whose view is already gone.
func (m *Manager) Forget(tabID string) bool {
	existed, _ := m.forget(tabID)
	return existed
}

func (m *Manager) forget(tabID string) (existed, hadPage bool) {
	m.presence.gone(tabID)
	m.holds.drop(tabID)
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return false, false
	}
	hadPage = m.created[tabID]
	delete(m.created, tabID)
	delete(m.tabs, tabID)
	delete(m.marks, tabID)
	delete(m.logs, tabID)
	delete(m.told, tabID)
	if ch := m.loads[tabID]; ch != nil {
		close(ch)
		delete(m.loads, tabID)
	}
	idx := 0
	next := m.order[:0]
	for i, id := range m.order {
		if id == tabID {
			idx = i
			continue
		}
		next = append(next, id)
	}
	m.order = next
	// Closing the selected tab selects its neighbour in the same project.
	if tab.Focused {
		var pick *Tab
		for i := idx; i < len(m.order) && pick == nil; i++ {
			if t := m.tabs[m.order[i]]; t != nil && t.ProjectID == tab.ProjectID {
				pick = t
			}
		}
		for i := min(idx, len(m.order)) - 1; i >= 0 && pick == nil; i-- {
			if t := m.tabs[m.order[i]]; t != nil && t.ProjectID == tab.ProjectID {
				pick = t
			}
		}
		if pick != nil {
			pick.Focused = true
		}
	}
	m.scheduleTabsSaveLocked()
	return true, hadPage
}

// List returns tabs, optionally filtered by project ids.
func (m *Manager) List(projectIDs []string) []Tab {
	m.mu.Lock()
	defer m.mu.Unlock()
	allow := map[string]struct{}{}
	for _, id := range projectIDs {
		allow[id] = struct{}{}
	}
	out := make([]Tab, 0, len(m.order))
	for _, id := range m.order {
		t := m.tabs[id]
		if t == nil {
			continue
		}
		if len(allow) > 0 {
			if _, ok := allow[t.ProjectID]; !ok {
				continue
			}
		}
		out = append(out, *t)
	}
	return out
}

// Get returns one tab.
func (m *Manager) Get(tabID string) (Tab, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.tabs[tabID]
	if !ok {
		return Tab{}, false
	}
	return *t, true
}

// ProjectOf returns the project owning a tab and whether the tab exists.
func (m *Manager) ProjectOf(tabID string) (string, bool) {
	t, ok := m.Get(tabID)
	return t.ProjectID, ok
}

// Focus selects a tab in its project's panel.
func (m *Manager) Focus(tabID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return errNoTab(tabID)
	}
	for _, t := range m.tabs {
		if t.ProjectID == tab.ProjectID {
			t.Focused = t.ID == tabID
		}
	}
	m.scheduleTabsSaveLocked()
	return nil
}

// SetDevice sizes a tab as a device ("desktop" or "" for the full panel),
// switches its user agent and reloads it.
func (m *Manager) SetDevice(tabID, spec string) (*Device, error) {
	device, err := ResolveDevice(spec)
	if err != nil {
		return nil, err
	}
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return nil, errNoTab(tabID)
	}
	tab.Device = device
	tab.UpdatedAt = time.Now().UnixMilli()
	hasSurface := m.surface != nil
	wasCreated := m.created[tabID] || m.creating[tabID] != nil
	if hasSurface && wasCreated {
		m.resetLoadLocked(tabID)
	}
	m.scheduleTabsSaveLocked()
	m.mu.Unlock()
	if hasSurface && wasCreated {
		surface, err := m.ensurePage(tabID)
		if err != nil {
			return nil, err
		}
		ua, width, height := "", defaultPageWidth, defaultPageHeight
		if device != nil {
			ua, width, height = device.UserAgent, device.Width, device.Height
		}
		surface.SizePage(tabID, width, height)
		_ = surface.SetUserAgent(tabID, ua)
		_ = surface.Command(tabID, NavReload)
	}
	return device, nil
}

// SetZoom sets a tab's page zoom (1 is 100%), clamped to a sane range.
func (m *Manager) SetZoom(tabID string, zoom float64) (float64, error) {
	if zoom <= 0 || math.IsNaN(zoom) {
		zoom = 1
	}
	zoom = math.Max(minZoom, math.Min(maxZoom, zoom))
	zoom = math.Round(zoom*100) / 100
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return 0, errNoTab(tabID)
	}
	tab.Zoom = zoom
	hasSurface := m.surface != nil
	wasCreated := m.created[tabID] || m.creating[tabID] != nil
	m.scheduleTabsSaveLocked()
	m.mu.Unlock()
	if hasSurface && wasCreated {
		if surface, err := m.ensurePage(tabID); err == nil {
			_ = surface.SetZoom(tabID, zoom)
		}
	}
	return zoom, nil
}

// PopOut moves a tab's page into its own window.
func (m *Manager) PopOut(tabID string) error {
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return errNoTab(tabID)
	}
	if m.surface == nil {
		m.mu.Unlock()
		return fmt.Errorf("The built-in browser is not available.")
	}
	title := tab.Title
	if title == "" {
		title = tab.URL
	}
	m.mu.Unlock()
	surface, err := m.ensurePage(tabID)
	if err != nil {
		return err
	}
	m.mu.Lock()
	if t, ok := m.tabs[tabID]; ok {
		t.PoppedOut = true
	}
	m.mu.Unlock()
	return surface.PopOut(tabID, title)
}

// Dock brings a popped-out tab back into the panel.
func (m *Manager) Dock(tabID string) error {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return err
	}
	return surface.Dock(tabID)
}

// MarkDocked records that a tab's own window closed and its page is back.
func (m *Manager) MarkDocked(tabID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.tabs[tabID]
	if !ok || !t.PoppedOut {
		return false
	}
	t.PoppedOut = false
	return true
}

// Find highlights the next match of text in a tab.
func (m *Manager) Find(tabID, text string, backwards bool) (bool, error) {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return false, err
	}
	return surface.Find(tabID, text, backwards)
}

// History returns recent visits.
func (m *Manager) History(limit int) []HistoryEntry {
	if m.hist == nil {
		return nil
	}
	return m.hist.List(limit)
}

// DeleteHistory removes entries matching rawURL from persistent history.
func (m *Manager) DeleteHistory(rawURL string) bool {
	if m.hist == nil {
		return false
	}
	return m.hist.Delete(rawURL)
}

// EnsurePage creates the native page for a tab if it has not been created yet,
// applying its saved zoom and device settings. Concurrent callers wait for the
// single creation to complete.
func (m *Manager) EnsurePage(tabID string) error {
	_, err := m.ensurePage(tabID)
	return err
}

// IsPageCreated reports whether the native page for tabID has been created.
func (m *Manager) IsPageCreated(tabID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.created[tabID]
}

// ensurePage is the single place that lazily creates a tab's native page on
// first show or first tool/command use.
func (m *Manager) ensurePage(tabID string) (Surface, error) {
	for {
		m.mu.Lock()
		tab, ok := m.tabs[tabID]
		if !ok {
			m.mu.Unlock()
			return nil, errNoTab(tabID)
		}
		surface := m.surface
		if surface == nil {
			m.mu.Unlock()
			return nil, fmt.Errorf("The built-in browser is not available.")
		}
		if m.created[tabID] {
			m.mu.Unlock()
			return surface, nil
		}
		if init := m.creating[tabID]; init != nil {
			m.mu.Unlock()
			<-init.done
			if init.err != nil {
				return nil, fmt.Errorf("Couldn't open that page: %w", init.err)
			}
			continue
		}
		init := &pageInit{done: make(chan struct{})}
		m.creating[tabID] = init
		u := tab.URL
		zoom := tab.Zoom
		dev := tab.Device
		ua := ""
		if dev != nil {
			ua = dev.UserAgent
		}
		if u != BlankURL {
			tab.Loading = true
			if m.loads[tabID] == nil {
				m.loads[tabID] = make(chan struct{})
			}
		}
		m.mu.Unlock()

		err := surface.EnsurePage(tabID, u, ua)
		if err == nil {
			if zoom > 0 && zoom != 1 {
				_ = surface.SetZoom(tabID, zoom)
			}
			if dev != nil {
				surface.SizePage(tabID, dev.Width, dev.Height)
			}
		}

		m.mu.Lock()
		delete(m.creating, tabID)
		init.err = err
		_, stillOpen := m.tabs[tabID]
		if err == nil && stillOpen {
			m.created[tabID] = true
		} else if err != nil && stillOpen {
			if t := m.tabs[tabID]; t != nil {
				t.Loading = false
			}
			if ch := m.loads[tabID]; ch != nil {
				close(ch)
				delete(m.loads, tabID)
			}
		}
		close(init.done)
		m.mu.Unlock()

		if err != nil {
			return nil, fmt.Errorf("Couldn't open that page: %w", err)
		}
		if !stillOpen {
			_ = surface.ClosePage(tabID)
			return nil, errNoTab(tabID)
		}
		return surface, nil
	}
}

func (m *Manager) surfaceFor(tabID string) (Surface, error) {
	return m.ensurePage(tabID)
}

// eval runs agent tooling in the isolated world, so a page's globals don't
// get in the way and the page can't see it.
func (m *Manager) eval(tabID, body string, timeout time.Duration) (json.RawMessage, error) {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return nil, err
	}
	return surface.Eval(tabID, body, false, timeout)
}

// ScreenshotDir is where captured PNGs go.
func ScreenshotDir() string {
	return filepath.Join(os.TempDir(), "qterm-browser")
}
