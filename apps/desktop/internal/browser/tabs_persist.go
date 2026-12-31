package browser

import (
	"encoding/json"
	"os"
	"path/filepath"
	"time"

	"qterm/internal/fsx"
)

const tabsSaveDelay = 300 * time.Millisecond

type savedTab struct {
	ID        string  `json:"id"`
	ProjectID string  `json:"projectId"`
	URL       string  `json:"url"`
	Title     string  `json:"title,omitempty"`
	Focused   bool    `json:"focused,omitempty"`
	Zoom      float64 `json:"zoom,omitempty"`
	DeviceID  string  `json:"deviceId,omitempty"`
}

// EnablePersistence stores open browser tabs under dataDir so workspace browser
// tabs come back on restart with their original IDs, URLs, zoom, and device.
func (m *Manager) EnablePersistence(dataDir string) {
	if dataDir == "" {
		return
	}
	m.mu.Lock()
	m.tabsPath = filepath.Join(dataDir, "browser-tabs.json")
	m.mu.Unlock()
}

// Restore registers tabs saved by a prior run without creating their native
// views. Each tab's page is created lazily on first show or tool/command use.
// Call once after SetSurface.
func (m *Manager) Restore() error {
	m.mu.Lock()
	path := m.tabsPath
	surface := m.surface
	m.mu.Unlock()
	if path == "" {
		return nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var saved []savedTab
	if err := json.Unmarshal(data, &saved); err != nil {
		return err
	}
	now := time.Now().UnixMilli()
	m.mu.Lock()
	for _, s := range saved {
		if s.ID == "" || m.tabs[s.ID] != nil {
			continue
		}
		u, err := NormalizeURL(ResolveInput(s.URL))
		if err != nil {
			u = BlankURL
		}
		zoom := s.Zoom
		if zoom < minZoom || zoom > maxZoom {
			zoom = 1
		}
		var dev *Device
		if s.DeviceID != "" {
			dev, _ = ResolveDevice(s.DeviceID)
		}
		tab := &Tab{
			ID:        s.ID,
			ProjectID: s.ProjectID,
			URL:       u,
			Title:     s.Title,
			OpenedAt:  now,
			UpdatedAt: now,
			Focused:   s.Focused,
			InApp:     surface != nil,
			Loading:   false,
			Zoom:      zoom,
			Device:    dev,
		}
		m.tabs[tab.ID] = tab
		m.order = append(m.order, tab.ID)
	}
	m.mu.Unlock()
	return nil
}

// Prune removes every tab for which keep returns false, closing any native
// page that was already created, and flushes persistence when anything dropped.
func (m *Manager) Prune(keep func(Tab) bool) int {
	var drop []string
	m.mu.Lock()
	for _, id := range m.order {
		if t := m.tabs[id]; t != nil && !keep(*t) {
			drop = append(drop, id)
		}
	}
	m.mu.Unlock()
	removed := 0
	for _, id := range drop {
		if m.Close(id) == nil {
			removed++
		}
	}
	if removed > 0 {
		m.FlushTabs()
	}
	return removed
}

// FlushTabs writes any pending tab persistence immediately (used in tests and shutdown).
func (m *Manager) FlushTabs() {
	m.tabsWriteMu.Lock()
	defer m.tabsWriteMu.Unlock()

	m.mu.Lock()
	if m.tabsSaveT != nil {
		m.tabsSaveT.Stop()
		m.tabsSaveT = nil
	}
	path := m.tabsPath
	if path == "" {
		m.mu.Unlock()
		return
	}
	rows := m.snapshotSavedTabsLocked()
	m.mu.Unlock()
	writeSavedTabs(path, rows)
}

func (m *Manager) scheduleTabsSaveLocked() {
	if m.tabsPath == "" || m.tabsSaveT != nil {
		return
	}
	m.tabsSaveT = time.AfterFunc(tabsSaveDelay, m.FlushTabs)
}

func (m *Manager) snapshotSavedTabsLocked() []savedTab {
	rows := make([]savedTab, 0, len(m.order))
	for _, id := range m.order {
		t := m.tabs[id]
		if t == nil {
			continue
		}
		row := savedTab{
			ID:        t.ID,
			ProjectID: t.ProjectID,
			URL:       t.URL,
			Title:     t.Title,
			Focused:   t.Focused,
			Zoom:      t.Zoom,
		}
		if t.Device != nil {
			row.DeviceID = t.Device.ID
		}
		rows = append(rows, row)
	}
	return rows
}

func writeSavedTabs(path string, rows []savedTab) {
	data, err := json.MarshalIndent(rows, "", "  ")
	if err != nil {
		return
	}
	_ = fsx.WriteFileAtomic(path, data, 0o600)
}
