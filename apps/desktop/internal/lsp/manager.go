package lsp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

type EmitFunc func(name string, data ...interface{})

type Manager struct {
	mu      sync.Mutex
	entries map[string]*entry
	emit    EmitFunc
	dataDir string
	// lastDiags caches the most recent publishDiagnostics per project+uri.
	lastDiags map[string]map[string][]interface{} // projectID -> uri -> diags
}

type entry struct {
	adapter    adapter
	projectID  string
	languageID string
	// startMu serialises starts: callers that arrive while the server is
	// installing wait for that attempt instead of launching a second one,
	// and a failed attempt can be retried by the next caller.
	startMu sync.Mutex
	mu      sync.Mutex
	conn    *Connection
	status  ServerStatus
	// closed is set when the project's servers are shut down; a start that
	// finishes after that disposes its connection instead of keeping it.
	closed bool
}

func NewManager(dataDir string) *Manager {
	if dataDir == "" {
		home, _ := os.UserHomeDir()
		dataDir = filepath.Join(home, ".qterm", "lsp")
	}
	_ = os.MkdirAll(dataDir, 0o755)
	return &Manager{
		entries:   map[string]*entry{},
		dataDir:   dataDir,
		lastDiags: map[string]map[string][]interface{}{},
	}
}

func (m *Manager) SetEmit(emit EmitFunc) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.emit = emit
}

func (m *Manager) key(projectID, specID string) string {
	return projectID + "::" + specID
}

func (m *Manager) Ensure(projectID, projectPath, languageID string) ServerStatus {
	ad := adapterForLanguage(languageID)
	if ad == nil {
		return ServerStatus{
			ProjectID: projectID, LanguageID: languageID,
			State: StateUnavailable, Detail: "No language server for this language",
		}
	}
	if ok, detail := ad.detect(); !ok {
		return ServerStatus{
			ProjectID: projectID, LanguageID: languageID,
			State: StateUnavailable, Detail: detail,
		}
	}

	e := m.entryFor(projectID, languageID, ad)
	if st, ok := e.readyStatus(); ok {
		return st
	}

	e.startMu.Lock()
	defer e.startMu.Unlock()
	// Another caller may have started it while this one waited.
	if st, ok := e.readyStatus(); ok {
		return st
	}
	e.mu.Lock()
	closed := e.closed
	old := e.conn
	e.conn = nil
	e.mu.Unlock()
	if closed {
		return ServerStatus{ProjectID: projectID, LanguageID: languageID, State: StateIdle}
	}
	if old != nil {
		_ = old.Dispose()
	}
	m.start(e, projectPath)
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.status
}

// entryFor returns the project's entry for this server, creating it once.
func (m *Manager) entryFor(projectID, languageID string, ad adapter) *entry {
	key := m.key(projectID, ad.id())
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.entries[key]
	if !ok {
		e = &entry{
			adapter:    ad,
			projectID:  projectID,
			languageID: languageID,
			status:     ServerStatus{ProjectID: projectID, LanguageID: languageID, State: StateIdle},
		}
		m.entries[key] = e
	}
	return e
}

func (e *entry) readyStatus() (ServerStatus, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.conn != nil && e.conn.IsReady() {
		return e.status, true
	}
	return ServerStatus{}, false
}

// start installs (when needed) and launches the server. Called with startMu held.
func (m *Manager) start(e *entry, projectPath string) {
	m.setStatus(e, StateStarting, "")
	launch, err := e.adapter.resolve(projectPath, filepath.Join(m.dataDir, e.projectID), func(detail string) {
		m.setStatus(e, StateInstalling, detail)
	})
	if err != nil {
		m.setStatus(e, StateError, err.Error())
		return
	}
	m.setStatus(e, StateStarting, "")
	var conn *Connection
	conn, err = startConnection(projectPath, launch, func(uri string, diags []interface{}) {
		m.emitDiagnostics(e, uri, diags)
	}, func() {
		e.mu.Lock()
		current := e.conn == conn
		e.mu.Unlock()
		if current {
			m.setStatus(e, StateError, "Language server exited")
		}
	})
	if err != nil {
		m.setStatus(e, StateError, err.Error())
		return
	}
	e.mu.Lock()
	if e.closed {
		e.mu.Unlock()
		_ = conn.Dispose()
		return
	}
	e.conn = conn
	e.mu.Unlock()
	m.setStatus(e, StateReady, "")
}

func (m *Manager) Request(projectID, projectPath, languageID, method string, params interface{}) Response {
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		return Response{Error: "Language server not ready: " + string(st.State)}
	}
	ad := adapterForLanguage(languageID)
	if ad == nil {
		return Response{Error: "No language server"}
	}
	conn := m.conn(projectID, ad)
	if conn == nil {
		return Response{Error: "Language server not running"}
	}
	raw, err := conn.Request(method, params)
	if err != nil {
		return Response{Error: err.Error()}
	}
	var result interface{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &result)
	}
	return Response{OK: true, Result: result}
}

func (m *Manager) Notify(projectID, projectPath, languageID, method string, params interface{}) {
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		return
	}
	ad := adapterForLanguage(languageID)
	if ad == nil {
		return
	}
	if conn := m.conn(projectID, ad); conn != nil {
		_ = conn.Notify(method, params)
	}
}

func (m *Manager) conn(projectID string, ad adapter) *Connection {
	m.mu.Lock()
	e := m.entries[m.key(projectID, ad.id())]
	m.mu.Unlock()
	if e == nil {
		return nil
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.conn
}

// ShutdownProject stops a project's servers and forgets its diagnostics.
// Servers are disposed outside the manager lock: Dispose waits up to a
// second for a polite shutdown.
func (m *Manager) ShutdownProject(projectID string) {
	m.mu.Lock()
	var doomed []*entry
	for key, e := range m.entries {
		if e.projectID != projectID {
			continue
		}
		doomed = append(doomed, e)
		delete(m.entries, key)
	}
	delete(m.lastDiags, projectID)
	m.mu.Unlock()
	disposeEntries(doomed)
}

func (m *Manager) ShutdownAll() {
	m.mu.Lock()
	doomed := make([]*entry, 0, len(m.entries))
	for key, e := range m.entries {
		doomed = append(doomed, e)
		delete(m.entries, key)
	}
	m.mu.Unlock()
	disposeEntries(doomed)
}

func disposeEntries(entries []*entry) {
	for _, e := range entries {
		e.mu.Lock()
		e.closed = true
		conn := e.conn
		e.conn = nil
		e.mu.Unlock()
		if conn != nil {
			_ = conn.Dispose()
		}
	}
}

func (m *Manager) setStatus(e *entry, state ServerState, detail string) {
	e.mu.Lock()
	e.status = ServerStatus{
		ProjectID: e.projectID, LanguageID: e.languageID, State: state, Detail: detail,
	}
	st := e.status
	e.mu.Unlock()
	m.mu.Lock()
	emit := m.emit
	m.mu.Unlock()
	if emit != nil {
		emit("lsp:status", st)
	}
}

func (m *Manager) emitDiagnostics(e *entry, uri string, diags []interface{}) {
	if diags == nil {
		diags = []interface{}{}
	}
	m.mu.Lock()
	if m.lastDiags == nil {
		m.lastDiags = map[string]map[string][]interface{}{}
	}
	byURI := m.lastDiags[e.projectID]
	if byURI == nil {
		byURI = map[string][]interface{}{}
		m.lastDiags[e.projectID] = byURI
	}
	cp := make([]interface{}, len(diags))
	copy(cp, diags)
	byURI[uri] = cp
	emit := m.emit
	m.mu.Unlock()
	if emit == nil {
		return
	}
	emit("lsp:diagnostics", DiagnosticsEvent{
		ProjectID: e.projectID, LanguageID: e.languageID, URI: uri, Diagnostics: diags,
	})
}

// KnownProblems returns cached diagnostics for a project, optionally filtered by path/URI.
func (m *Manager) KnownProblems(projectID string, paths []string) []DiagnosticsEvent {
	m.mu.Lock()
	defer m.mu.Unlock()
	byURI := m.lastDiags[projectID]
	if byURI == nil {
		return nil
	}
	want := map[string]struct{}{}
	for _, p := range paths {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		want[p] = struct{}{}
		if !strings.HasPrefix(p, "file://") {
			want["file://"+p] = struct{}{}
		}
	}
	out := make([]DiagnosticsEvent, 0, len(byURI))
	for uri, diags := range byURI {
		if len(want) > 0 {
			match := false
			if _, ok := want[uri]; ok {
				match = true
			} else {
				path := strings.TrimPrefix(uri, "file://")
				if _, ok := want[path]; ok {
					match = true
				}
				for w := range want {
					if strings.HasSuffix(path, w) || strings.HasSuffix(uri, w) {
						match = true
						break
					}
				}
			}
			if !match {
				continue
			}
		}
		cp := make([]interface{}, len(diags))
		copy(cp, diags)
		out = append(out, DiagnosticsEvent{
			ProjectID: projectID, URI: uri, Diagnostics: cp,
		})
	}
	return out
}
