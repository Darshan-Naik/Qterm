package browser

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const maxHistory = 80

// HistoryEntry is one visited page for address-bar suggestions.
type HistoryEntry struct {
	URL         string `json:"url"`
	Title       string `json:"title"`
	Visits      int    `json:"visits"`
	LastVisitAt int64  `json:"lastVisitAt"`
}

// History persists recent visits under the app data dir.
type History struct {
	mu    sync.Mutex
	path  string
	rows  []HistoryEntry
	saveT *time.Timer
}

// historySaveDelay batches writes: a page load records a visit, and loads
// come in bursts.
const historySaveDelay = time.Second

// NewHistory loads or creates history.json next to config.
func NewHistory(dataDir string) *History {
	h := &History{path: filepath.Join(dataDir, "browser-history.json")}
	_ = h.load()
	return h
}

func (h *History) load() error {
	data, err := os.ReadFile(h.path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var rows []HistoryEntry
	if err := json.Unmarshal(data, &rows); err != nil {
		return err
	}
	h.rows = rows
	return nil
}

// saveLocked schedules a write; the file is replaced atomically.
func (h *History) saveLocked() {
	if h.saveT != nil {
		return
	}
	h.saveT = time.AfterFunc(historySaveDelay, h.flush)
}

func (h *History) flush() {
	h.mu.Lock()
	h.saveT = nil
	data, err := json.MarshalIndent(h.rows, "", "  ")
	h.mu.Unlock()
	if err != nil {
		return
	}
	tmp := h.path + ".tmp"
	if os.WriteFile(tmp, data, 0o644) == nil {
		_ = os.Rename(tmp, h.path)
	}
}

// RecordVisit bumps a URL and trims the list.
func (h *History) RecordVisit(rawURL, title string) {
	if h == nil || rawURL == "" {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now().UnixMilli()
	for i := range h.rows {
		if h.rows[i].URL == rawURL {
			h.rows[i].Visits++
			h.rows[i].LastVisitAt = now
			if title != "" {
				h.rows[i].Title = title
			}
			sort.SliceStable(h.rows, func(a, b int) bool {
				return h.rows[a].LastVisitAt > h.rows[b].LastVisitAt
			})
			h.saveLocked()
			return
		}
	}
	h.rows = append(h.rows, HistoryEntry{
		URL: rawURL, Title: title, Visits: 1, LastVisitAt: now,
	})
	sort.Slice(h.rows, func(i, j int) bool {
		return h.rows[i].LastVisitAt > h.rows[j].LastVisitAt
	})
	if len(h.rows) > maxHistory {
		h.rows = h.rows[:maxHistory]
	}
	h.saveLocked()
}

// List returns newest-first history, optionally filtered by project (ignored for now).
func (h *History) List(limit int) []HistoryEntry {
	if h == nil {
		return nil
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if limit <= 0 || limit > len(h.rows) {
		limit = len(h.rows)
	}
	out := make([]HistoryEntry, limit)
	copy(out, h.rows[:limit])
	return out
}

// Delete removes every entry matching rawURL and persists immediately.
func (h *History) Delete(rawURL string) bool {
	if h == nil {
		return false
	}
	target := strings.TrimSpace(rawURL)
	if target == "" {
		return false
	}
	h.mu.Lock()
	kept := make([]HistoryEntry, 0, len(h.rows))
	removed := false
	for _, row := range h.rows {
		if row.URL == target {
			removed = true
			continue
		}
		kept = append(kept, row)
	}
	if !removed {
		h.mu.Unlock()
		return false
	}
	h.rows = kept
	if h.saveT != nil {
		h.saveT.Stop()
		h.saveT = nil
	}
	data, err := json.MarshalIndent(h.rows, "", "  ")
	path := h.path
	h.mu.Unlock()
	if err == nil {
		tmp := path + ".tmp"
		if os.WriteFile(tmp, data, 0o644) == nil {
			_ = os.Rename(tmp, path)
		}
	}
	return true
}

// Clear forgets every visit, on disk too.
func (h *History) Clear() {
	if h == nil {
		return
	}
	h.mu.Lock()
	h.rows = nil
	if h.saveT != nil {
		h.saveT.Stop()
	}
	h.mu.Unlock()
	h.flush()
}
