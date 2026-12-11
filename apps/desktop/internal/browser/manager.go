package browser

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Tab is one tracked browser page backed by an in-app webview when a Surface
// is attached. Agents and the panel share this list.
type Tab struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	URL       string `json:"url"`
	Title     string `json:"title"`
	OpenedAt  int64  `json:"openedAt"`
	UpdatedAt int64  `json:"updatedAt"`
	// Focused means the user should see this tab selected in the panel.
	Focused bool `json:"focused"`
	// InApp is true when the page is shown in a Qterm webview window.
	InApp bool `json:"inApp"`
}

// Manager tracks tabs and history for the built-in browser surface.
type Manager struct {
	mu       sync.Mutex
	tabs     map[string]*Tab
	order    []string
	marks    map[string][]AnnotationView
	surface  Surface
	external OpenExternalFunc
	hist     *History
	bridge   *EvalBridge
}

// NewManager creates an empty tab registry.
func NewManager(hist *History, external OpenExternalFunc) *Manager {
	return &Manager{
		tabs:     make(map[string]*Tab),
		order:    nil,
		marks:    make(map[string][]AnnotationView),
		external: external,
		hist:     hist,
	}
}

// SetSurface attaches the in-app webview driver.
func (m *Manager) SetSurface(surface Surface) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.surface = surface
}

// SetBridge attaches the JS eval callback server.
func (m *Manager) SetBridge(bridge *EvalBridge) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.bridge = bridge
}

// Open creates a tab, records history, and loads the URL in-app when possible.
func (m *Manager) Open(projectID, rawURL string, focus bool) (Tab, error) {
	u, err := NormalizeURL(rawURL)
	if err != nil {
		return Tab{}, err
	}
	now := time.Now().UnixMilli()
	tab := &Tab{
		ID:        uuid.NewString(),
		ProjectID: projectID,
		URL:       u,
		Title:     u,
		OpenedAt:  now,
		UpdatedAt: now,
		Focused:   focus,
		InApp:     true,
	}
	m.mu.Lock()
	surface := m.surface
	if focus {
		for _, t := range m.tabs {
			t.Focused = false
		}
	}
	m.tabs[tab.ID] = tab
	m.order = append(m.order, tab.ID)
	out := *tab
	m.mu.Unlock()

	if surface != nil {
		if err := surface.EnsurePage(out.ID, out.Title, out.URL); err != nil {
			_ = m.forget(out.ID)
			return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
		}
		// Always reveal in-app pages so the user can see agent browsing;
		// focus=true also raises the window to the front.
		_ = surface.FocusPage(out.ID)
	} else if m.external != nil {
		if err := m.external(u); err != nil {
			return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
		}
		m.mu.Lock()
		if t, ok := m.tabs[out.ID]; ok {
			t.InApp = false
			out = *t
		}
		m.mu.Unlock()
	}
	if m.hist != nil {
		m.hist.RecordVisit(u, "")
	}
	return out, nil
}

// Navigate updates a tab’s URL and loads it in-app.
func (m *Manager) Navigate(tabID, rawURL string) (Tab, error) {
	u, err := NormalizeURL(rawURL)
	if err != nil {
		return Tab{}, err
	}
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return Tab{}, fmt.Errorf("No browser tab %q.", tabID)
	}
	tab.URL = u
	tab.Title = u
	tab.UpdatedAt = time.Now().UnixMilli()
	tab.InApp = m.surface != nil
	out := *tab
	surface := m.surface
	m.mu.Unlock()

	if surface != nil {
		if err := surface.NavigatePage(out.ID, out.Title, out.URL); err != nil {
			return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
		}
	} else if m.external != nil {
		if err := m.external(u); err != nil {
			return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
		}
	}
	if m.hist != nil {
		m.hist.RecordVisit(u, "")
	}
	return out, nil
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

// Close removes a tab and its webview.
func (m *Manager) Close(tabID string) error {
	if !m.forget(tabID) {
		return fmt.Errorf("No browser tab %q.", tabID)
	}
	m.mu.Lock()
	surface := m.surface
	m.mu.Unlock()
	if surface != nil {
		_ = surface.ClosePage(tabID)
	}
	return nil
}

// Forget drops a tab after its webview was closed by the user.
func (m *Manager) Forget(tabID string) bool {
	return m.forget(tabID)
}

func (m *Manager) forget(tabID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return false
	}
	delete(m.tabs, tabID)
	delete(m.marks, tabID)
	next := m.order[:0]
	for _, id := range m.order {
		if id != tabID {
			next = append(next, id)
		}
	}
	m.order = next
	return true
}

// List returns tabs, optionally filtered by project ids.
func (m *Manager) List(projectIDs []string) []Tab {
	m.mu.Lock()
	defer m.mu.Unlock()
	allow := map[string]struct{}{}
	for _, id := range projectIDs {
		if id != "" {
			allow[id] = struct{}{}
		}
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

// ProjectOf returns the project owning a tab.
func (m *Manager) ProjectOf(tabID string) string {
	t, ok := m.Get(tabID)
	if !ok {
		return ""
	}
	return t.ProjectID
}

// Focus marks a tab as the active one and shows its webview.
func (m *Manager) Focus(tabID string) error {
	m.mu.Lock()
	if _, ok := m.tabs[tabID]; !ok {
		m.mu.Unlock()
		return fmt.Errorf("No browser tab %q.", tabID)
	}
	for id, t := range m.tabs {
		t.Focused = id == tabID
	}
	surface := m.surface
	m.mu.Unlock()
	if surface != nil {
		_ = surface.FocusPage(tabID)
	}
	return nil
}

// Reload reloads the focused page for a tab.
func (m *Manager) Reload(tabID string) error {
	m.mu.Lock()
	if _, ok := m.tabs[tabID]; !ok {
		m.mu.Unlock()
		return fmt.Errorf("No browser tab %q.", tabID)
	}
	surface := m.surface
	m.mu.Unlock()
	if surface == nil {
		return fmt.Errorf("In-app browser is not ready.")
	}
	return surface.ReloadPage(tabID)
}

// SetTitle updates a tab title.
func (m *Manager) SetTitle(tabID, title string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if t, ok := m.tabs[tabID]; ok {
		t.Title = title
		t.UpdatedAt = time.Now().UnixMilli()
		if m.hist != nil {
			m.hist.RecordVisit(t.URL, title)
		}
	}
}

// SyncURL updates the tracked URL after in-page navigation.
func (m *Manager) SyncURL(tabID, rawURL, title string) {
	u, err := NormalizeURL(rawURL)
	if err != nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if t, ok := m.tabs[tabID]; ok {
		t.URL = u
		if title != "" {
			t.Title = title
		}
		t.UpdatedAt = time.Now().UnixMilli()
		if m.hist != nil {
			m.hist.RecordVisit(u, title)
		}
	}
}

// History returns recent visits.
func (m *Manager) History(limit int) []HistoryEntry {
	if m.hist == nil {
		return nil
	}
	return m.hist.List(limit)
}

// Snapshot captures a compact DOM summary for agents.
func (m *Manager) Snapshot(tabID string, maxNodes, maxText int) (SnapshotResult, error) {
	raw, err := m.eval(tabID, snapshotJS(maxNodes, maxText), defaultEvalTimeout)
	if err != nil {
		return SnapshotResult{}, err
	}
	out, err := DecodeSnapshot(raw)
	if err != nil {
		return SnapshotResult{}, err
	}
	m.mu.Lock()
	if marks := m.marks[tabID]; len(marks) > 0 {
		out.Marks = append([]AnnotationView(nil), marks...)
	}
	if t, ok := m.tabs[tabID]; ok {
		if out.Title != "" {
			t.Title = out.Title
		}
		if out.URL != "" {
			t.URL = out.URL
		}
		t.UpdatedAt = time.Now().UnixMilli()
	}
	m.mu.Unlock()
	return out, nil
}

// Act performs a page interaction.
func (m *Manager) Act(tabID string, req ActRequest) (json.RawMessage, error) {
	body, err := actJS(req)
	if err != nil {
		return nil, err
	}
	return m.eval(tabID, body, defaultEvalTimeout)
}

// Annotate draws or clears marks on the page.
func (m *Manager) Annotate(tabID string, req AnnotateRequest) (AnnotationView, error) {
	if req.Clear && strings.TrimSpace(req.Label) == "" && strings.TrimSpace(req.Ref) == "" && strings.TrimSpace(req.Selector) == "" {
		_, err := m.eval(tabID, annotateJS(req, ""), defaultEvalTimeout)
		if err != nil {
			return AnnotationView{}, err
		}
		m.mu.Lock()
		delete(m.marks, tabID)
		m.mu.Unlock()
		return AnnotationView{}, nil
	}
	id := uuid.NewString()
	raw, err := m.eval(tabID, annotateJS(req, id), defaultEvalTimeout)
	if err != nil {
		return AnnotationView{}, err
	}
	view := AnnotationView{
		ID:       id,
		Ref:      req.Ref,
		Selector: req.Selector,
		Label:    req.Label,
		Color:    req.Color,
	}
	if len(raw) > 0 && string(raw) != "null" {
		_ = json.Unmarshal(raw, &view)
		if view.ID == "" {
			view.ID = id
		}
		if view.Label == "" {
			view.Label = req.Label
		}
	}
	m.mu.Lock()
	m.marks[tabID] = append(m.marks[tabID], view)
	m.mu.Unlock()
	return view, nil
}

// Annotations returns stored marks for a tab.
func (m *Manager) Annotations(tabID string) []AnnotationView {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]AnnotationView(nil), m.marks[tabID]...)
}

func (m *Manager) eval(tabID, body string, timeout time.Duration) (json.RawMessage, error) {
	m.mu.Lock()
	if _, ok := m.tabs[tabID]; !ok {
		m.mu.Unlock()
		return nil, fmt.Errorf("No browser tab %q.", tabID)
	}
	surface := m.surface
	m.mu.Unlock()
	if surface == nil {
		return nil, fmt.Errorf("In-app browser is not ready.")
	}
	return surface.Eval(tabID, body, timeout)
}
