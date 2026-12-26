package control

import (
	"bufio"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"sync"
)

const maxLineBytes = 1_000_000

// Server is the unix-domain control listener.
type Server struct {
	mu     sync.Mutex
	path   string
	ln     net.Listener
	file   os.FileInfo // the socket ln made, to tell it from a later one
	host   Host
	closed bool
}

// NewServer prepares a control server under dataDir.
func NewServer(dataDir string, host Host) *Server {
	return &Server{
		path: filepath.Join(dataDir, SocketName),
		host: host,
	}
}

// Path returns the socket path (also set in QTERM_CONTROL_SOCK).
func (s *Server) Path() string { return s.path }

// Start listens on the socket.
func (s *Server) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln != nil {
		return nil
	}
	_ = os.Remove(s.path)
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return err
	}
	ln, err := net.Listen("unix", s.path)
	if err != nil {
		return err
	}
	// Closing would unlink whatever is at the path by then; Stop checks first.
	if u, ok := ln.(*net.UnixListener); ok {
		u.SetUnlinkOnClose(false)
	}
	_ = os.Chmod(s.path, 0o600)
	s.file, _ = os.Lstat(s.path)
	s.ln = ln
	s.closed = false
	go s.acceptLoop(ln)
	return nil
}

// Stop closes the listener and removes its socket file. A restarted app may
// already be listening at the same path, and that one is left alone.
func (s *Server) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	if s.ln != nil {
		_ = s.ln.Close()
		s.ln = nil
	}
	if now, err := os.Lstat(s.path); err == nil && s.file != nil && os.SameFile(now, s.file) {
		_ = os.Remove(s.path)
	}
	s.file = nil
}

func (s *Server) acceptLoop(ln net.Listener) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			s.mu.Lock()
			closed := s.closed
			s.mu.Unlock()
			if closed {
				return
			}
			continue
		}
		go s.serve(conn)
	}
}

// serve reads one request per line. Requests run concurrently and replies are
// matched by id, so a slow tool (wait_session) never holds up a fast one on
// the same connection.
func (s *Server) serve(conn net.Conn) {
	defer conn.Close()
	out := &connWriter{conn: conn}
	r := bufio.NewReaderSize(conn, 64*1024)
	for {
		line, tooLong, err := readBoundedLine(r, maxLineBytes)
		if tooLong {
			return
		}
		if len(line) > 0 {
			go s.handleLine(out, string(trimNL(line)))
		}
		if err != nil {
			return
		}
	}
}

func readBoundedLine(r *bufio.Reader, limit int) ([]byte, bool, error) {
	var out []byte
	for {
		frag, isPrefix, err := r.ReadLine()
		if len(out)+len(frag) > limit {
			return nil, true, nil
		}
		out = append(out, frag...)
		if !isPrefix || err != nil {
			return out, false, err
		}
	}
}

// connWriter serialises replies so concurrent handlers never interleave lines.
type connWriter struct {
	mu   sync.Mutex
	conn net.Conn
}

func (w *connWriter) write(raw []byte) {
	w.mu.Lock()
	defer w.mu.Unlock()
	_, _ = w.conn.Write(raw)
}

func trimNL(b []byte) []byte {
	for len(b) > 0 && (b[len(b)-1] == '\n' || b[len(b)-1] == '\r') {
		b = b[:len(b)-1]
	}
	return b
}

// Meta requests served here rather than as tools.
const (
	// listRequest returns the tools the caller may see.
	listRequest = "__list__"
	// allowedRequest filters args.tools (names served elsewhere, such as the
	// stdio bridge's own tools) down to the ones the caller may use.
	allowedRequest = "__allowed__"
)

func (s *Server) handleLine(out *connWriter, line string) {
	if line == "" {
		return
	}
	var req Request
	if err := json.Unmarshal([]byte(line), &req); err != nil {
		return
	}
	if req.ID == "" || req.Tool == "" {
		return
	}
	if req.CallerSessionID == "" {
		s.respond(out, Response{ID: req.ID, OK: false, Error: "No caller session."})
		return
	}
	if s.host == nil {
		s.respond(out, Response{ID: req.ID, OK: false, Error: "Control plane is not ready."})
		return
	}
	switch req.Tool {
	case listRequest:
		s.respond(out, Response{ID: req.ID, OK: true, Result: s.listFor(req.CallerSessionID)})
		return
	case allowedRequest:
		names := []string{}
		if c, ok := s.host.Caller(req.CallerSessionID); ok {
			names = AllowedNames(c, stringList(req.Args["tools"]), ToolOpts{ComputerUse: s.host.ComputerUseEnabled()})
		}
		s.respond(out, Response{ID: req.ID, OK: true, Result: names})
		return
	}
	result, err := RunTool(s.host, req.Tool, req.CallerSessionID, req.Args)
	if err != nil {
		msg := err.Error()
		if _, ok := err.(*Error); !ok {
			msg = "Qterm could not complete that action."
		}
		s.respond(out, Response{ID: req.ID, OK: false, Error: msg})
		return
	}
	s.respond(out, Response{ID: req.ID, OK: true, Result: result})
}

// listFor is the caller's tool list. A session the app doesn't know gets none.
func (s *Server) listFor(callerID string) []map[string]any {
	c, ok := s.host.Caller(callerID)
	if !ok {
		return []map[string]any{}
	}
	opts := ToolOpts{ComputerUse: s.host.ComputerUseEnabled()}
	tools := WithBrowserTools(ToolsForCaller(c, opts))
	for _, t := range s.host.ListExtensionAgentTools() {
		if Visible(c, t.Name, opts) {
			tools = append(tools, t)
		}
	}
	out := make([]map[string]any, 0, len(tools))
	for _, t := range tools {
		out = append(out, map[string]any{
			"name": t.Name, "description": t.Description, "inputSchema": t.InputSchema,
		})
	}
	return out
}

func stringList(v any) []string {
	items, _ := v.([]any)
	out := make([]string, 0, len(items))
	for _, item := range items {
		if s, ok := item.(string); ok && s != "" {
			out = append(out, s)
		}
	}
	return out
}

func (s *Server) respond(out *connWriter, resp Response) {
	raw, err := json.Marshal(resp)
	if err != nil {
		return
	}
	raw = append(raw, '\n')
	out.write(raw)
}
