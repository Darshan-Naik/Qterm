package appext

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	autoUpdateFirst = 15 * time.Second
	autoUpdateEvery = 30 * time.Minute
)

// Catalog lists the extension catalog. A look at it is also a chance to
// bring auto-updating installs up to it.
func (m *Manager) Catalog(fresh bool) CatalogList {
	list := m.catalog.List(fresh)
	if list.Error == "" {
		go m.AutoUpdate()
	}
	return list
}

var readmeNames = []string{"README.md", "readme.md", "Readme.md"}

// Readme is an installed extension's README.md, or a catalog one's (kind
// "catalog", key = folder).
func (m *Manager) Readme(kind, key string) (string, bool) {
	if kind == "catalog" {
		return m.catalog.Readme(key)
	}
	ext := m.registry.Get(key)
	if ext == nil {
		return "", false
	}
	for _, name := range readmeNames {
		data, err := os.ReadFile(filepath.Join(ext.Dir, name))
		if err == nil {
			if len(data) > 200_000 {
				data = data[:200_000]
			}
			return string(data), true
		}
	}
	return "", false
}

// SetAutoUpdate turns the updater on or off for one catalog install.
func (m *Manager) SetAutoUpdate(id string, on bool) {
	m.mu.Lock()
	if m.registry.recordOf(id) == nil {
		m.mu.Unlock()
		return
	}
	m.persist.UpdateRecord(id, func(r *Record) {
		v := on
		r.AutoUpdate = &v
	})
	m.notifyChanged()
	m.mu.Unlock()
	if on {
		go m.AutoUpdate()
	}
}

// Update moves one catalog install to the catalog's copy now, asking the
// user as any install does.
func (m *Manager) Update(id string) InstallResult {
	rec := m.registry.recordOf(id)
	if rec == nil || !FromCatalog(*rec) {
		return InstallResult{Error: "That extension isn't from the catalog."}
	}
	list := m.catalog.List(false)
	for _, e := range list.Entries {
		if e.Manifest.ID == id {
			return m.Install(InstallRequest{Kind: InstallCatalog, Location: e.Folder})
		}
	}
	if list.Error != "" {
		return InstallResult{Error: list.Error}
	}
	return InstallResult{Error: "It's no longer in the catalog."}
}

var autoUpdateMu sync.Mutex

// AutoUpdate moves every catalog install that auto-updates to the catalog's
// copy, keeping its grants and whether it is on. Calls made while one runs
// are dropped.
func (m *Manager) AutoUpdate() {
	if !autoUpdateMu.TryLock() {
		return
	}
	defer autoUpdateMu.Unlock()
	var candidates []Record
	for _, r := range m.persist.ListRecords() {
		if AutoUpdates(r) {
			candidates = append(candidates, r)
		}
	}
	if len(candidates) == 0 {
		return
	}
	list := m.catalog.List(false)
	// Offline or rate limited: try again next time.
	if list.Error != "" {
		return
	}
	for _, r := range candidates {
		for _, e := range list.Entries {
			if e.Manifest.ID != r.ID {
				continue
			}
			installed := ""
			if ext := m.registry.Get(r.ID); ext != nil && ext.Manifest != nil {
				installed = ext.Manifest.Version
			}
			if !CatalogHasUpdate(e, r, installed) {
				break
			}
			res := m.Install(InstallRequest{Kind: InstallCatalog, Location: e.Folder, Origin: OriginAuto})
			if res.Error != "" {
				m.registry.AppendLog(r.ID, "error", fmt.Sprintf("Couldn't update to %s: %s", e.Manifest.Version, res.Error))
				m.notifyChanged()
			}
			break
		}
	}
}

// startAutoUpdates runs the updater 15s after launch and every 30 minutes.
func (m *Manager) startAutoUpdates() {
	m.stopAuto = make(chan struct{})
	stop := m.stopAuto
	go func() {
		first := time.NewTimer(autoUpdateFirst)
		defer first.Stop()
		every := time.NewTicker(autoUpdateEvery)
		defer every.Stop()
		for {
			select {
			case <-stop:
				return
			case <-first.C:
				m.AutoUpdate()
			case <-every.C:
				m.AutoUpdate()
			}
		}
	}()
}
