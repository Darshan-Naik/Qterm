package lsp

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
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
	docs    *documents
	// closed is set when the project's servers are shut down; a start that
	// finishes after that disposes its connection instead of keeping it.
	closed bool
	// startedAt and failedAt are when the last attempt began and gave up. A
	// failed start isn't retried until retryCooldown has passed: requests come
	// with every hover, and each would launch (or install) it again.
	startedAt time.Time
	failedAt  time.Time
}

// retryCooldown is swapped by tests.
var retryCooldown = 15 * time.Second

var errNotRunning = errors.New("The language server is not running.")

// maxDetailBytes cuts only a runaway error: the whole of it is what the user looks
// at to find out what is wrong.
const maxDetailBytes = 4000

func failureDetail(what string, err error) string {
	detail := what + ": " + err.Error()
	if len(detail) > maxDetailBytes {
		detail = strings.ToValidUTF8(detail[:maxDetailBytes], "")
	}
	return detail
}

// notReady says why a server can't answer, for whoever asked.
func notReady(st ServerStatus) error {
	if st.Detail != "" {
		return errors.New(st.Detail)
	}
	return fmt.Errorf("The language server is %s.", st.State)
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

	e := m.entryFor(projectID, languageID, ad)
	if st, ok := e.settledStatus(); ok {
		return st
	}

	e.startMu.Lock()
	defer e.startMu.Unlock()
	// Another caller may have started it while this one waited.
	if st, ok := e.settledStatus(); ok {
		return st
	}
	if ok, detail := ad.detect(projectPath); !ok {
		e.fail()
		m.setStatus(e, StateUnavailable, detail)
		return e.currentStatus()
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
	if !m.start(e, projectPath) {
		e.fail()
	}
	return e.currentStatus()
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

// settledStatus is the server's status when there is nothing to start: it is
// ready, or its last start failed too recently to try again.
func (e *entry) settledStatus() (ServerStatus, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.conn != nil && e.conn.IsReady() {
		return e.status, true
	}
	if !e.failedAt.IsZero() && time.Since(e.failedAt) < retryCooldown {
		return e.status, true
	}
	return ServerStatus{}, false
}

func (e *entry) currentStatus() ServerStatus {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.status
}

func (e *entry) fail() {
	e.mu.Lock()
	e.failedAt = time.Now()
	e.mu.Unlock()
}

// live is the running connection and its documents, nil when there is none.
func (e *entry) live() (*Connection, *documents) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.conn == nil || !e.conn.IsReady() {
		return nil, nil
	}
	return e.conn, e.docs
}

// entry is the project's server for a language, nil when it never started.
func (m *Manager) entry(projectID, languageID string) *entry {
	ad := adapterForLanguage(languageID)
	if ad == nil {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.entries[m.key(projectID, ad.id())]
}

// start installs (when needed) and launches the server, reporting whether it
// came up. Called with startMu held.
func (m *Manager) start(e *entry, projectPath string) bool {
	e.mu.Lock()
	e.startedAt, e.failedAt = time.Now(), time.Time{}
	e.mu.Unlock()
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
		m.setStatus(e, StateError, failureDetail("Install failed", err))
		return false
	}
	m.setStatus(e, StateStarting, "")
	conn, err := startConnection(projectPath, launch, func(uri string, diags []interface{}) {
		m.emitDiagnostics(e, uri, diags)
	}, func(gone *Connection) { m.handleExit(e, gone) })
	if err != nil {
		m.setStatus(e, StateError, failureDetail("Server failed to start", err))
		return false
	}
	e.mu.Lock()
	if e.closed {
		e.mu.Unlock()
		_ = conn.Dispose()
		return true
	}
	e.conn = conn
	e.docs = newDocuments(conn.Notify)
	e.mu.Unlock()
	m.setStatus(e, StateReady, "")
	return true
}

// handleExit drops a server that died on its own, so the next request starts
// a fresh one; the editor opens its files with that one again.
func (m *Manager) handleExit(e *entry, conn *Connection) {
	e.mu.Lock()
	if e.conn != conn {
		e.mu.Unlock()
		return
	}
	e.conn, e.docs = nil, nil
	// One that dies as soon as it is up would otherwise be relaunched by
	// every hover.
	if time.Since(e.startedAt) < retryCooldown {
		e.failedAt = time.Now()
	}
	e.mu.Unlock()
	m.forgetDiagnostics(e)
	m.setStatus(e, StateError, "Language server exited")
}

// forgetDiagnostics drops what a server reported: nothing will correct it now.
func (m *Manager) forgetDiagnostics(e *entry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for uri := range m.lastDiags[e.projectID] {
		if adapterForLanguage(LanguageIDForPath(uriToPath(uri))) == e.adapter {
			delete(m.lastDiags[e.projectID], uri)
		}
	}
}

func (m *Manager) Request(projectID, projectPath, languageID, method string, params interface{}) Response {
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		return Response{Error: notReady(st).Error()}
	}
	e := m.entry(projectID, languageID)
	if e == nil {
		return Response{Error: errNotRunning.Error()}
	}
	conn, _ := e.live()
	if conn == nil {
		return Response{Error: errNotRunning.Error()}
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

// Notify forwards one of the editor's notifications, reporting whether a
// running server took it.
func (m *Manager) Notify(projectID, projectPath, languageID, method string, params interface{}) bool {
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		return false
	}
	e := m.entry(projectID, languageID)
	if e == nil {
		return false
	}
	conn, docs := e.live()
	return conn != nil && docs.notify(method, params) == nil
}

// Shutdown stops the servers of the projects picked and forgets their
// diagnostics. Servers are disposed outside the manager lock: Dispose waits up
// to a second for a polite shutdown.
func (m *Manager) Shutdown(of func(projectID string) bool) {
	m.mu.Lock()
	var doomed []*entry
	for key, e := range m.entries {
		if !of(e.projectID) {
			continue
		}
		doomed = append(doomed, e)
		delete(m.entries, key)
	}
	for projectID := range m.lastDiags {
		if of(projectID) {
			delete(m.lastDiags, projectID)
		}
	}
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

// maxIDInDirName keeps the name of a worktree's data folder, whose id holds a
// whole path, within what a disk takes.
const maxIDInDirName = 100

// safeDirName is id as a folder name. One that had to be changed says so with
// a hash, or two worktrees could end up sharing a server's data.
func safeDirName(id string) string {
	safe := strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			return r
		}
		return '_'
	}, id)
	if safe == id && len(safe) <= maxIDInDirName {
		return safe
	}
	h := fnv.New64a()
	_, _ = h.Write([]byte(id))
	if len(safe) > maxIDInDirName {
		safe = safe[:maxIDInDirName]
	}
	return fmt.Sprintf("%s-%x", safe, h.Sum64())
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
		return CheckResult{Reason: notReady(st).Error()}
	}
	key := m.key(projectID, ad.id())
	e := m.entry(projectID, languageID)
	if e == nil {
		return CheckResult{Reason: errNotRunning.Error()}
	}
	conn, docs := e.live()
	if conn == nil {
		return CheckResult{Reason: errNotRunning.Error()}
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
	if docs.editorHas(path) {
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

	uri = docs.borrowAnew(uri, languageID, string(text))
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
	if docs.release(uri) {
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
