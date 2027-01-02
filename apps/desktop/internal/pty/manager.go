package pty

import (
	"errors"
	"io"
	"maps"
	"os"
	"os/exec"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/shellint"
)

type terminal interface {
	Read(p []byte) (int, error)
	Write(p []byte) (int, error)
	Resize(size Size) error
	Wait() int
	Kill()
	PID() int
	Close() error
}

type Session struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	ProjectID string    `json:"projectId"`
	Cwd       string    `json:"cwd"`
	Pinned    bool      `json:"pinned"`
	CreatedAt time.Time `json:"createdAt"`

	term   terminal
	mu     sync.Mutex
	closed bool
	// drained closes once everything the program printed has been handed on,
	// done once the exit handler has returned.
	drained chan struct{}
	done    chan struct{}
	// gate tracks the user's unsent input and lines up prompts around it.
	gate inputGate
	// hidden and size are guarded by the manager's mu.
	hidden bool
	size   Size
	env    map[string]string
}

// Getenv is a variable this terminal was given of its own, "" for any other.
func (s *Session) Getenv(key string) string { return s.env[key] }

// GivenEnv are the names of the variables it was given of its own.
func (s *Session) GivenEnv() []string { return slices.Sorted(maps.Keys(s.env)) }

// Size is a terminal's grid.
type Size struct{ Cols, Rows uint16 }

// DefaultSize is what a terminal starts with until a pane fits it.
var DefaultSize = Size{Cols: 80, Rows: 24}

// Done is closed when the session is over and its exit handler has run.
func (s *Session) Done() <-chan struct{} { return s.done }

// drainGrace is how long a finished session's last output may take to arrive.
// A program it left in the background can hold the terminal open for good.
const drainGrace = 500 * time.Millisecond

type DataHandler func(sessionID string, data []byte)
type ExitHandler func(sessionID string, code int)

type Manager struct {
	mu         sync.RWMutex
	sessions   map[string]*Session
	shell      string
	integDir   string
	pathPrefix string // prepended to PATH so `q-term` resolves inside panes
	extraEnv   map[string]string
	onData     DataHandler
	onExit     ExitHandler
}

func NewManager(shell string, onData DataHandler, onExit ExitHandler) *Manager {
	if shell == "" {
		shell = defaultShell()
	}
	return &Manager{
		sessions: make(map[string]*Session),
		shell:    shell,
		onData:   onData,
		onExit:   onExit,
	}
}

func defaultShell() string {
	if runtime.GOOS == "windows" {
		if pwsh, err := exec.LookPath("pwsh.exe"); err == nil {
			return pwsh
		}
		if ps, err := exec.LookPath("powershell.exe"); err == nil {
			return ps
		}
		return "cmd.exe"
	}
	if sh := os.Getenv("SHELL"); sh != "" {
		return sh
	}
	if runtime.GOOS == "linux" {
		if _, err := os.Stat("/bin/bash"); err == nil {
			return "/bin/bash"
		}
	}
	return "/bin/zsh"
}

func (m *Manager) SetShell(shell string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if shell != "" {
		m.shell = shell
	}
}

func (m *Manager) SetIntegrationDir(dir string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.integDir = dir
}

// SetPathPrefix prepends dir to each session PATH (app binary dir for `q-term`).
func (m *Manager) SetPathPrefix(dir string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.pathPrefix = strings.TrimSpace(dir)
}

// SetExtraEnv merges key/value pairs into every new session environment
// (for example the control-plane socket path).
func (m *Manager) SetExtraEnv(env map[string]string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if env == nil {
		m.extraEnv = nil
		return
	}
	cp := make(map[string]string, len(env))
	for k, v := range env {
		k = strings.TrimSpace(k)
		if k == "" {
			continue
		}
		cp[k] = v
	}
	m.extraEnv = cp
}

type CreateOpts struct {
	ID        string
	Name      string
	ProjectID string
	Cwd       string
	Pinned    bool
	CreatedAt time.Time // zero → now
	// Argv runs a program instead of the user's shell. It isn't told which
	// session it is in: an agent it starts is not one of the app's.
	Argv []string
	// Hidden leaves it out of List until Reveal: it isn't one of the user's
	// terminals.
	Hidden bool
	Size   Size // zero → DefaultSize
	// Env is set for this terminal alone, over what they all get.
	Env map[string]string
}

func (m *Manager) Create(opts CreateOpts) (*Session, error) {
	id := opts.ID
	if id == "" {
		id = uuid.NewString()
	}
	name := opts.Name
	if name == "" {
		name = "Terminal"
	}
	cwd := opts.Cwd
	if cwd == "" {
		home, err := os.UserHomeDir()
		if err == nil {
			cwd = home
		}
	}
	created := opts.CreatedAt
	if created.IsZero() {
		created = time.Now()
	}

	m.mu.RLock()
	shell := m.shell
	integDir := m.integDir
	pathPrefix := m.pathPrefix
	extraEnv := m.extraEnv
	m.mu.RUnlock()

	argv := opts.Argv
	var extra []string
	if len(argv) == 0 {
		args, shellEnv := shellint.Wrap(shell, integDir, "")
		argv, extra = append([]string{shell}, args...), shellEnv
	}
	env := append(os.Environ(),
		"TERM=xterm-256color",
		"COLORTERM=truecolor",
		"TERM_PROGRAM=qterm",
	)
	if len(opts.Argv) == 0 {
		// Identity injection — same pattern as Ghostty GHOSTTY_SESSION_ID / cmux CMUX_SURFACE_ID.
		// Agents, hook relays, and MCP children inherit these; outside Qterm they are unset
		// so global CLI plugins no-op.
		env = append(env, "QTERM=1", "QTERM_SESSION_ID="+id, "QTERM_PROJECT_ID="+opts.ProjectID)
	}
	if pathPrefix != "" {
		path := pathPrefix
		if cur := os.Getenv("PATH"); cur != "" {
			path = pathPrefix + string(os.PathListSeparator) + cur
		}
		env = append(env, "PATH="+path)
	}
	for k, v := range extraEnv {
		env = append(env, k+"="+v)
	}
	for k, v := range opts.Env {
		env = append(env, k+"="+v)
	}
	if len(extra) > 0 {
		env = append(env, extra...)
	}

	size := opts.Size
	if size == (Size{}) {
		size = DefaultSize
	}
	term, err := startTerminal(argv, cwd, env, size)
	if err != nil {
		return nil, err
	}

	sess := &Session{
		ID:        id,
		Name:      name,
		ProjectID: opts.ProjectID,
		Cwd:       cwd,
		Pinned:    opts.Pinned,
		CreatedAt: created,
		term:      term,
		drained:   make(chan struct{}),
		done:      make(chan struct{}),
		gate:      newInputGate(),
		hidden:    opts.Hidden,
		size:      size,
		env:       opts.Env,
	}

	m.mu.Lock()
	m.sessions[id] = sess
	m.mu.Unlock()

	go m.readLoop(sess)
	go m.waitLoop(sess)

	return sess, nil
}

func (m *Manager) readLoop(sess *Session) {
	defer close(sess.drained)
	buf := make([]byte, 32<<10)
	for {
		n, err := sess.term.Read(buf)
		if n > 0 && m.onData != nil {
			chunk := make([]byte, n)
			copy(chunk, buf[:n])
			m.onData(sess.ID, chunk)
		}
		if err != nil {
			return
		}
	}
}

func (m *Manager) waitLoop(sess *Session) {
	defer close(sess.done)
	code := sess.term.Wait()
	// The program is gone, but its last lines may still be in the terminal:
	// closing now would cut them off.
	select {
	case <-sess.drained:
	case <-time.After(drainGrace):
	}
	sess.mu.Lock()
	if !sess.closed && sess.term != nil {
		sess.closed = true
		_ = sess.term.Close()
	}
	sess.mu.Unlock()
	m.mu.Lock()
	// A session restarted under the same id has taken its place.
	if m.sessions[sess.ID] == sess {
		delete(m.sessions, sess.ID)
	}
	m.mu.Unlock()
	if m.onExit != nil {
		m.onExit(sess.ID, code)
	}
}

func (m *Manager) Write(id string, data []byte) error {
	m.mu.RLock()
	sess, ok := m.sessions[id]
	m.mu.RUnlock()
	if !ok {
		return nil
	}
	return sess.writeQuiet(data)
}

func (s *Session) openTerm() terminal {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}
	return s.term
}

// writeQuiet writes to the PTY if it is still open, treating a closed or
// tearing-down PTY pipe as a clean no-op.
func (s *Session) writeQuiet(data []byte) error {
	term := s.openTerm()
	if term == nil {
		return nil
	}
	if _, err := term.Write(data); err != nil {
		if isClosedPTYErr(err) {
			return nil
		}
		return err
	}
	return nil
}

func (m *Manager) Resize(id string, cols, rows uint16) error {
	m.mu.Lock()
	sess, ok := m.sessions[id]
	if ok {
		sess.size = Size{Cols: cols, Rows: rows}
	}
	m.mu.Unlock()
	if !ok {
		return nil
	}
	sess.mu.Lock()
	defer sess.mu.Unlock()
	if sess.closed || sess.term == nil {
		return nil
	}
	if err := sess.term.Resize(Size{Cols: cols, Rows: rows}); err != nil {
		if isClosedPTYErr(err) {
			return nil
		}
		return err
	}
	return nil
}

func isClosedPTYErr(err error) bool {
	return errors.Is(err, os.ErrClosed) || errors.Is(err, io.ErrClosedPipe) || isClosedPTYErrno(err)
}

func (m *Manager) Kill(id string) error {
	m.mu.RLock()
	sess, ok := m.sessions[id]
	m.mu.RUnlock()
	if !ok {
		return nil
	}
	if sess.term != nil {
		sess.term.Kill()
	}
	sess.mu.Lock()
	if !sess.closed && sess.term != nil {
		sess.closed = true
		_ = sess.term.Close()
	}
	sess.mu.Unlock()
	return nil
}

func (m *Manager) Rename(id, name string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	sess, ok := m.sessions[id]
	if !ok {
		return false
	}
	sess.Name = name
	return true
}

func (m *Manager) SetPinned(id string, pinned bool) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	sess, ok := m.sessions[id]
	if !ok {
		return false
	}
	sess.Pinned = pinned
	return true
}

func (m *Manager) SetProject(id, projectID, cwd string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	sess, ok := m.sessions[id]
	if !ok {
		return false
	}
	sess.ProjectID = projectID
	if cwd != "" {
		sess.Cwd = cwd
	}
	return true
}

func (m *Manager) Get(id string) (*Session, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	s, ok := m.sessions[id]
	return s, ok
}

// SizeOf is a session's grid, also once it has ended.
func (m *Manager) SizeOf(sess *Session) Size {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return sess.size
}

// List is the user's terminals: all but the hidden ones.
func (m *Manager) List() []*Session {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]*Session, 0, len(m.sessions))
	for _, s := range m.sessions {
		if !s.hidden {
			out = append(out, s)
		}
	}
	return out
}

// Reveal makes a hidden session one of the user's terminals.
func (m *Manager) Reveal(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.sessions[id]; ok {
		s.hidden = false
	}
}

// ShellPID returns the shell PID for a live session, or 0 if missing.
func (m *Manager) ShellPID(id string) (int, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	s, ok := m.sessions[id]
	if !ok || s.term == nil {
		return 0, false
	}
	pid := s.term.PID()
	return pid, pid > 0
}

func (m *Manager) CloseAll() {
	m.mu.RLock()
	ids := make([]string, 0, len(m.sessions))
	for id := range m.sessions {
		ids = append(ids, id)
	}
	m.mu.RUnlock()
	for _, id := range ids {
		_ = m.Kill(id)
	}
}
