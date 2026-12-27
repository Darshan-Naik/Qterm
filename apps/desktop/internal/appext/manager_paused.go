package appext

// Every extension held off at once. Live, so getting out from under a bad
// one never costs the agents a restart, and each one's own switch stays as
// the user left it.

// Paused reports whether every extension is held off.
func (m *Manager) Paused() bool { return m.registry.Paused() }

// SetPaused holds every extension off, or lets the ones that are on run again.
func (m *Manager) SetPaused(on bool) {
	m.mu.Lock()
	changed := m.setPausedLocked(on)
	m.mu.Unlock()
	if !changed {
		return
	}
	m.notifyChanged()
	if m.OnPaused != nil {
		m.OnPaused()
	}
}

func (m *Manager) setPausedLocked(on bool) bool {
	if m.registry.Paused() == on {
		return false
	}
	m.persist.SetPaused(on)
	m.registry.paused.Store(on)
	for _, ext := range m.registry.All() {
		if !on {
			m.workers.Start(ext.ID)
			continue
		}
		m.workers.Stop(ext.ID)
		m.registry.SetBackground(ext.ID, "none")
		if m.cb != nil {
			m.cb.CloseExtensionWindows(ext.ID)
		}
	}
	return true
}

// anyRuns reports whether some extension is on and not held off.
func (m *Manager) anyRuns() bool {
	if m.registry.Paused() {
		return false
	}
	for _, rec := range m.persist.ListRecords() {
		if rec.Enabled {
			return true
		}
	}
	return false
}

// WindowReady: the main window has drawn. True once, when this launch held
// extensions off because the last one never got here, for the user to be told.
func (m *Manager) WindowReady() bool {
	m.startup.ready()
	m.mu.Lock()
	defer m.mu.Unlock()
	held := m.heldAtStart
	m.heldAtStart = false
	return held
}
