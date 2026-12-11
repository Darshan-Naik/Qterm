package lsp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

type EmitFunc func(name string, data ...interface{})

type Manager struct {
	mu      sync.Mutex
	entries map[string]*entry
	emit    EmitFunc
	dataDir string
}

type entry struct {
	adapter    adapter
	projectID  string
	languageID string
	conn       *Connection
	status     ServerStatus
	startOnce  *sync.Once
	mu         sync.Mutex
}

func NewManager(dataDir string) *Manager {
	if dataDir == "" {
		home, _ := os.UserHomeDir()
		dataDir = filepath.Join(home, ".qterm", "lsp")
	}
	_ = os.MkdirAll(dataDir, 0o755)
	return &Manager{
		entries: map[string]*entry{},
		dataDir: dataDir,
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

	key := m.key(projectID, ad.id())
	m.mu.Lock()
	e, ok := m.entries[key]
	if !ok {
		e = &entry{
			adapter:    ad,
			projectID:  projectID,
			languageID: languageID,
			status:     ServerStatus{ProjectID: projectID, LanguageID: languageID, State: StateIdle},
			startOnce:  &sync.Once{},
		}
		m.entries[key] = e
	}
	m.mu.Unlock()

	e.mu.Lock()
	if e.conn != nil && e.conn.IsReady() {
		st := e.status
		e.mu.Unlock()
		return st
	}
	e.mu.Unlock()

	e.startOnce.Do(func() {
		m.setStatus(e, StateInstalling, "Preparing language server…")
		launch, err := ad.resolve(projectPath, filepath.Join(m.dataDir, projectID), func(detail string) {
			m.setStatus(e, StateInstalling, detail)
		})
		if err != nil {
			m.setStatus(e, StateError, err.Error())
			return
		}
		m.setStatus(e, StateStarting, "Starting…")
		conn, err := startConnection(projectPath, launch, func(uri string, diags []interface{}) {
			m.emitDiagnostics(e, uri, diags)
		}, func() {
			m.setStatus(e, StateError, "Language server exited")
		})
		if err != nil {
			m.setStatus(e, StateError, err.Error())
			return
		}
		e.mu.Lock()
		e.conn = conn
		e.mu.Unlock()
		m.setStatus(e, StateReady, "")
	})

	e.mu.Lock()
	st := e.status
	failed := st.State == StateError || st.State == StateUnavailable
	e.mu.Unlock()
	if failed {
		e.startOnce = &sync.Once{}
	}
	return st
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
	m.mu.Lock()
	e := m.entries[m.key(projectID, ad.id())]
	m.mu.Unlock()
	if e == nil || e.conn == nil {
		return Response{Error: "Language server not running"}
	}
	raw, err := e.conn.Request(method, params)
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
	m.mu.Lock()
	e := m.entries[m.key(projectID, ad.id())]
	m.mu.Unlock()
	if e == nil || e.conn == nil {
		return
	}
	_ = e.conn.Notify(method, params)
}

func (m *Manager) ShutdownProject(projectID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, e := range m.entries {
		if e.projectID != projectID {
			continue
		}
		if e.conn != nil {
			_ = e.conn.Dispose()
		}
		delete(m.entries, key)
	}
}

func (m *Manager) ShutdownAll() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, e := range m.entries {
		if e.conn != nil {
			_ = e.conn.Dispose()
		}
		delete(m.entries, key)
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
	m.mu.Lock()
	emit := m.emit
	m.mu.Unlock()
	if emit == nil {
		return
	}
	if diags == nil {
		diags = []interface{}{}
	}
	emit("lsp:diagnostics", DiagnosticsEvent{
		ProjectID: e.projectID, LanguageID: e.languageID, URI: uri, Diagnostics: diags,
	})
}
