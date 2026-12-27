package appext

import (
	"sync"
	"sync/atomic"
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
	mu      sync.RWMutex
	loaded  map[string]*Loaded
	persist Persistence
	// paused holds every extension off at once, whichever are switched on.
	paused atomic.Bool
}

// NewRegistry creates an empty registry backed by persist. Records are read
// on every host call and event, so they are kept in memory and re-read only
// after a write through the registry's own persistence.
func NewRegistry(persist Persistence) *Registry {
	if persist != nil {
		persist = &cachedPersist{inner: persist}
	}
	r := &Registry{
		loaded:  map[string]*Loaded{},
		persist: persist,
	}
	if persist != nil {
		r.paused.Store(persist.Paused())
	}
	return r
}

// cachedPersist keeps the last ListRecords until the next write.
type cachedPersist struct {
	inner   Persistence
	mu      sync.Mutex
	records []Record
	valid   bool
}

func (c *cachedPersist) ListRecords() []Record {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.valid {
		c.records = c.inner.ListRecords()
		c.valid = true
	}
	out := make([]Record, len(c.records))
	copy(out, c.records)
	return out
}

func (c *cachedPersist) drop() {
	c.mu.Lock()
	c.valid = false
	c.mu.Unlock()
}

func (c *cachedPersist) PutRecord(r Record) { c.inner.PutRecord(r); c.drop() }
func (c *cachedPersist) UpdateRecord(id string, mutate func(*Record)) {
	c.inner.UpdateRecord(id, mutate)
	c.drop()
}
func (c *cachedPersist) RemoveRecord(id string) { c.inner.RemoveRecord(id); c.drop() }
func (c *cachedPersist) Paused() bool           { return c.inner.Paused() }
func (c *cachedPersist) SetPaused(on bool)      { c.inner.SetPaused(on) }

func (r *Registry) recordOf(id string) *Record {
	if r.persist == nil {
		return nil
	}
	for _, rec := range r.persist.ListRecords() {
		if rec.ID == id {
			cp := rec
			cp.Granted = append([]string(nil), rec.Granted...)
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

// Paused reports whether every extension is held off.
func (r *Registry) Paused() bool { return r.paused.Load() }

// Active returns a loaded, enabled extension with a valid manifest, unless
// all of them are held off.
func (r *Registry) Active(id string) *Loaded {
	if r.Paused() {
		return nil
	}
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
	info := Info{
		ID:         rec.ID,
		Enabled:    rec.Enabled,
		Source:     rec.Source,
		Granted:    append([]string(nil), rec.Granted...),
		Background: "none",
		Logs:       nil,
	}
	info.AutoUpdate = rec.AutoUpdate == nil || *rec.AutoUpdate
	info.Pending = []string{}
	info.Paused = r.Paused()

	r.mu.RLock()
	ext := r.loaded[rec.ID]
	if ext != nil {
		info.Error = ext.Error
		info.Background = ext.Background
		info.Rev = ext.Rev
		info.Logs = append([]LogLine(nil), ext.Logs...)
		if ext.Manifest != nil {
			info.Name = ext.Manifest.Name
			info.Version = ext.Manifest.Version
			info.Description = ext.Manifest.Description
			info.Author = ext.Manifest.Author
			info.Homepage = ext.Manifest.Homepage
			info.Screenshots = append([]string(nil), ext.Manifest.Screenshots...)
			info.Capabilities = append([]string(nil), ext.Manifest.Capabilities...)
			info.Contributes = ext.Manifest.Contributes
			info.HasMain = ext.Manifest.Main != ""
			info.Pending = PendingGrants(ext.Manifest.Capabilities, rec.Granted)
		}
	}
	r.mu.RUnlock()

	if info.Name == "" {
		info.Name = rec.ID
	}
	return info
}

// WorkerOf returns the current worker for id under the registry lock.
func (r *Registry) WorkerOf(id string) *Worker {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if ext := r.loaded[id]; ext != nil {
		return ext.Worker
	}
	return nil
}

// SetWorker attaches worker to a loaded extension under the registry lock.
func (r *Registry) SetWorker(id string, w *Worker) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if ext := r.loaded[id]; ext != nil {
		ext.Worker = w
	}
}

// TakeWorker removes and returns the current worker for id under the registry lock.
func (r *Registry) TakeWorker(id string) *Worker {
	r.mu.Lock()
	defer r.mu.Unlock()
	ext := r.loaded[id]
	if ext == nil || ext.Worker == nil {
		return nil
	}
	w := ext.Worker
	ext.Worker = nil
	return w
}

// ClearWorkerIf clears the worker for id only if it still matches w.
func (r *Registry) ClearWorkerIf(id string, w *Worker) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	ext := r.loaded[id]
	if ext == nil || ext.Worker != w {
		return false
	}
	ext.Worker = nil
	return true
}

// SetBackground updates background status for a loaded extension.
func (r *Registry) SetBackground(id, status string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if ext := r.loaded[id]; ext != nil {
		ext.Background = status
	}
}

// BackgroundOf is how an extension's script is doing.
func (r *Registry) BackgroundOf(id string) string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if ext := r.loaded[id]; ext != nil {
		return ext.Background
	}
	return "none"
}

// PendingGrants is what caps asks for that granted doesn't hold.
func PendingGrants(caps, granted []string) []string {
	held := map[string]struct{}{}
	for _, g := range granted {
		held[g] = struct{}{}
	}
	out := []string{}
	for _, c := range caps {
		if _, ok := held[c]; !ok {
			out = append(out, c)
		}
	}
	return out
}
