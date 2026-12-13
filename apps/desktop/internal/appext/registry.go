package appext

import (
	"sync"
	"time"
)

// Loaded is one extension as currently held in memory.
type Loaded struct {
	ID         string
	Dir        string
	Manifest   *Manifest
	Error      string
	Rev        int
	Background string // none|running|stopped|needs-approval|failed
	Worker     *Worker
	Logs       []LogLine
}

// Registry holds the in-memory loaded map, grants helpers, and logs.
type Registry struct {
	mu     sync.RWMutex
	loaded map[string]*Loaded
	persist Persistence
}

// NewRegistry creates an empty registry backed by persist.
func NewRegistry(persist Persistence) *Registry {
	return &Registry{
		loaded:  map[string]*Loaded{},
		persist: persist,
	}
}

func (r *Registry) recordOf(id string) *Record {
	if r.persist == nil {
		return nil
	}
	for _, rec := range r.persist.ListRecords() {
		if rec.ID == id {
			cp := rec
			return &cp
		}
	}
	return nil
}

// Get returns a loaded extension or nil.
func (r *Registry) Get(id string) *Loaded {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.loaded[id]
}

// Set stores or replaces a loaded entry.
func (r *Registry) Set(ext *Loaded) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.loaded[ext.ID] = ext
}

// Delete removes a loaded entry.
func (r *Registry) Delete(id string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.loaded, id)
}

// All returns a snapshot of loaded extensions.
func (r *Registry) All() []*Loaded {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*Loaded, 0, len(r.loaded))
	for _, ext := range r.loaded {
		out = append(out, ext)
	}
	return out
}

// GrantsOf returns capabilities the user granted that the manifest still asks for.
func (r *Registry) GrantsOf(id string) []string {
	rec := r.recordOf(id)
	ext := r.Get(id)
	if rec == nil || ext == nil || ext.Manifest == nil {
		return nil
	}
	granted := map[string]struct{}{}
	for _, g := range rec.Granted {
		granted[g] = struct{}{}
	}
	out := make([]string, 0, len(ext.Manifest.Capabilities))
	for _, cap := range ext.Manifest.Capabilities {
		if _, ok := granted[cap]; ok {
			out = append(out, cap)
		}
	}
	return out
}

// HasGrant reports whether the extension may use capability.
func (r *Registry) HasGrant(id, capability string) bool {
	for _, g := range r.GrantsOf(id) {
		if g == capability {
			return true
		}
	}
	return false
}

// Active returns a loaded, enabled extension with a valid manifest.
func (r *Registry) Active(id string) *Loaded {
	rec := r.recordOf(id)
	ext := r.Get(id)
	if rec == nil || !rec.Enabled || ext == nil || ext.Manifest == nil {
		return nil
	}
	return ext
}

// AppendLog adds a capped log line.
func (r *Registry) AppendLog(id, level, text string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	ext := r.loaded[id]
	if ext == nil {
		return
	}
	if len(text) > 4000 {
		text = text[:4000]
	}
	ext.Logs = append(ext.Logs, LogLine{TS: time.Now().UnixMilli(), Level: level, Text: text})
	if len(ext.Logs) > MaxLogLines {
		ext.Logs = append([]LogLine(nil), ext.Logs[len(ext.Logs)-MaxLogLines:]...)
	}
}

// ListInfo builds Info rows for every persisted record.
func (r *Registry) ListInfo() []Info {
	if r.persist == nil {
		return nil
	}
	records := r.persist.ListRecords()
	out := make([]Info, 0, len(records))
	for _, rec := range records {
		out = append(out, r.infoOf(rec))
	}
	return out
}

// InfoOf returns Info for one id, or nil.
func (r *Registry) InfoOf(id string) *Info {
	rec := r.recordOf(id)
	if rec == nil {
		return nil
	}
	info := r.infoOf(*rec)
	return &info
}

func (r *Registry) infoOf(rec Record) Info {
	ext := r.Get(rec.ID)
	info := Info{
		ID:         rec.ID,
		Enabled:    rec.Enabled,
		Source:     rec.Source,
		Granted:    append([]string(nil), rec.Granted...),
		Background: "none",
		Logs:       nil,
	}
	if ext != nil {
		info.Error = ext.Error
		info.Background = ext.Background
		info.Logs = append([]LogLine(nil), ext.Logs...)
		if ext.Manifest != nil {
			info.Name = ext.Manifest.Name
			info.Version = ext.Manifest.Version
			info.Description = ext.Manifest.Description
			info.Author = ext.Manifest.Author
			info.Capabilities = append([]string(nil), ext.Manifest.Capabilities...)
			info.Contributes = ext.Manifest.Contributes
		}
	}
	if info.Name == "" {
		info.Name = rec.ID
	}
	return info
}

// SetBackground updates background status for a loaded extension.
func (r *Registry) SetBackground(id, status string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if ext := r.loaded[id]; ext != nil {
		ext.Background = status
	}
}
