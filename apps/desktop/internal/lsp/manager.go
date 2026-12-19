package lsp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type EmitFunc func(name string, data ...interface{})

type Manager struct {
	mu      sync.Mutex
	entries map[string]*entry
	emit    EmitFunc
	dataDir string
	// lastDiags caches the most recent publishDiagnostics per project+uri.
	lastDiags map[string]map[string][]interface{} // projectID -> uri -> diags
	// waiters are checks waiting on the next report for a document, by
	// entry key + "::" + uri.
	waiters map[string]map[chan struct{}]struct{}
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
	// openURIs are documents the editor has open with this server (didOpen
	// without a didClose yet), so a check from elsewhere doesn't open one twice.
	openURIs map[string]bool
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
		waiters:   map[string]map[chan struct{}]struct{}{},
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
	if ok, detail := ad.detect(projectPath); !ok {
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
	launch, err := e.adapter.resolve(resolveContext{
		projectPath: projectPath,
		dataDir:     filepath.Join(m.dataDir, "workspaces", safeDirName(e.projectID)),
		sharedDir:   m.dataDir,
		onProgress: func(detail string) {
			m.setStatus(e, StateInstalling, detail)
		},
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
	e.openURIs = map[string]bool{}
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
	m.mu.Lock()
	e := m.entries[m.key(projectID, ad.id())]
	m.mu.Unlock()
	if e == nil {
		return
	}
	uri := documentURI(params)
	e.mu.Lock()
	conn := e.conn
	if uri != "" && e.openURIs != nil {
		switch method {
		case "textDocument/didOpen":
			e.openURIs[uriToPath(uri)] = true
		case "textDocument/didClose":
			delete(e.openURIs, uriToPath(uri))
		}
	}
	e.mu.Unlock()
	if conn != nil {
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
	if len(diags) > 0 {
		cp := make([]interface{}, len(diags))
		copy(cp, diags)
		byURI[uri] = cp
	} else {
		delete(byURI, uri)
	}
	emit := m.emit
	waiters := m.waiters[m.key(e.projectID, e.adapter.id())+"::"+uriToPath(uri)]
	for ch := range waiters {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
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
				path := uriToPath(uri)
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

func safeDirName(id string) string {
	var b strings.Builder
	for _, r := range id {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	return b.String()
}

// How long a file's check waits for the server's first word on it, and how
// long after that for it to go quiet (servers often report syntax problems
// first and type problems a moment later).
var (
	firstReportWait = 20 * time.Second
	settleWait      = 1500 * time.Millisecond
)

// CheckResult is what a language server found in one file.
type CheckResult struct {
	Checked     bool
	Reason      string
	Diagnostics []interface{}
}

// CheckFile has the file's language server look at it as it is on disk and
// returns what it found. A file open in the editor is reported as the editor
// has it instead (unsaved edits included).
func (m *Manager) CheckFile(projectID, projectPath, absPath string) CheckResult {
	languageID := LanguageIDForPath(absPath)
	ad := adapterForLanguage(languageID)
	if ad == nil {
		label := strings.TrimPrefix(filepath.Ext(absPath), ".")
		if label == "" {
			label = "these"
		}
		return CheckResult{Reason: "No language server for " + label + " files."}
	}
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		reason := st.Detail
		if reason == "" {
			reason = "The language server is " + string(st.State) + "."
		}
		return CheckResult{Reason: reason}
	}
	key := m.key(projectID, ad.id())
	m.mu.Lock()
	e := m.entries[key]
	m.mu.Unlock()
	if e == nil {
		return CheckResult{Reason: "The language server is not running."}
	}
	uri := pathToURI(absPath)
	path := uriToPath(uri)
	// A server may report on the file's real path (macOS's /tmp is a link
	// to /private/tmp), so either one counts as this file.
	names := []string{path}
	if real, err := filepath.EvalSymlinks(absPath); err == nil && real != absPath {
		names = append(names, uriToPath(pathToURI(real)))
	}
	isThis := func(u string) bool {
		p := uriToPath(u)
		for _, n := range names {
			if p == n {
				return true
			}
		}
		return false
	}
	read := func() []interface{} {
		m.mu.Lock()
		defer m.mu.Unlock()
		for u, diags := range m.lastDiags[projectID] {
			if isThis(u) {
				cp := make([]interface{}, len(diags))
				copy(cp, diags)
				return cp
			}
		}
		return []interface{}{}
	}
	e.mu.Lock()
	conn := e.conn
	editorHasIt := e.openURIs[path]
	e.mu.Unlock()
	if conn == nil {
		return CheckResult{Reason: "The language server is not running."}
	}
	if editorHasIt {
		return CheckResult{Checked: true, Diagnostics: read()}
	}
	text, err := os.ReadFile(absPath)
	if err != nil {
		return CheckResult{Reason: "The file could not be read."}
	}

	ch := make(chan struct{}, 1)
	m.mu.Lock()
	for _, n := range names {
		waitKey := key + "::" + n
		set := m.waiters[waitKey]
		if set == nil {
			set = map[chan struct{}]struct{}{}
			m.waiters[waitKey] = set
		}
		set[ch] = struct{}{}
	}
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		for _, n := range names {
			waitKey := key + "::" + n
			delete(m.waiters[waitKey], ch)
			if len(m.waiters[waitKey]) == 0 {
				delete(m.waiters, waitKey)
			}
		}
		m.mu.Unlock()
	}()
	next := func(d time.Duration) bool {
		t := time.NewTimer(d)
		defer t.Stop()
		select {
		case <-ch:
			return true
		case <-t.C:
			return false
		}
	}

	_ = conn.Notify("textDocument/didOpen", map[string]interface{}{
		"textDocument": map[string]interface{}{
			"uri": uri, "languageId": languageID, "version": 1, "text": string(text),
		},
	})
	reported := next(firstReportWait)
	var diags []interface{}
	if reported {
		diags = read()
		// Until the server has been quiet for a moment.
		for next(settleWait) {
			diags = read()
		}
	}
	// Unless the editor opened it meanwhile, in which case it is the editor's.
	e.mu.Lock()
	editorHasIt = e.openURIs[path]
	e.mu.Unlock()
	if !editorHasIt {
		_ = conn.Notify("textDocument/didClose", map[string]interface{}{
			"textDocument": map[string]interface{}{"uri": uri},
		})
		m.mu.Lock()
		for u := range m.lastDiags[projectID] {
			if isThis(u) {
				delete(m.lastDiags[projectID], u)
			}
		}
		m.mu.Unlock()
	}
	if !reported {
		return CheckResult{Reason: "The language server did not report on the file in time."}
	}
	return CheckResult{Checked: true, Diagnostics: diags}
}
