package browser

import (
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Tab is one tracked browser page. Without a native webview, the system
// browser opens the URL; the app keeps the tab list so agents and the panel
// share the same surface.
type Tab struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	URL       string `json:"url"`
	Title     string `json:"title"`
	OpenedAt  int64  `json:"openedAt"`
	UpdatedAt int64  `json:"updatedAt"`
	// Focused means the user should see this tab selected in the panel.
	Focused bool `json:"focused"`
}

// OpenFunc opens a URL in the host environment (system browser).
type OpenFunc func(url string) error

// Manager tracks tabs and history for the built-in browser surface.
type Manager struct {
	mu     sync.Mutex
	tabs   map[string]*Tab
	order  []string
	open   OpenFunc
	hist   *History
}

// NewManager creates an empty tab registry.
func NewManager(hist *History, open OpenFunc) *Manager {
	if open == nil {
		open = func(string) error { return fmt.Errorf("No browser opener.") }
	}
	return &Manager{
		tabs:  make(map[string]*Tab),
		order: nil,
		open:  open,
		hist:  hist,
	}
}

// Open creates a tab, records history, and opens the URL externally.
func (m *Manager) Open(projectID, rawURL string, focus bool) (Tab, error) {
	u, err := NormalizeURL(rawURL)
	if err != nil {
		return Tab{}, err
	}
	if err := m.open(u); err != nil {
		return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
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
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if focus {
		for _, t := range m.tabs {
			t.Focused = false
		}
	}
	m.tabs[tab.ID] = tab
	m.order = append(m.order, tab.ID)
	if m.hist != nil {
		m.hist.RecordVisit(u, "")
	}
	return *tab, nil
}

// Navigate updates a tab’s URL and opens it.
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
	out := *tab
	m.mu.Unlock()
	if err := m.open(u); err != nil {
		return Tab{}, fmt.Errorf("Couldn’t open that page: %w", err)
	}
	if m.hist != nil {
		m.hist.RecordVisit(u, "")
	}
	return out, nil
}

// Close removes a tab.
func (m *Manager) Close(tabID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return fmt.Errorf("No browser tab %q.", tabID)
	}
	delete(m.tabs, tabID)
	next := m.order[:0]
	for _, id := range m.order {
		if id != tabID {
			next = append(next, id)
		}
	}
	m.order = next
	return nil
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

// Focus marks a tab as the active one in the panel.
func (m *Manager) Focus(tabID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return fmt.Errorf("No browser tab %q.", tabID)
	}
	for id, t := range m.tabs {
		t.Focused = id == tabID
	}
	return nil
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

// History returns recent visits.
func (m *Manager) History(limit int) []HistoryEntry {
	if m.hist == nil {
		return nil
	}
	return m.hist.List(limit)
}
