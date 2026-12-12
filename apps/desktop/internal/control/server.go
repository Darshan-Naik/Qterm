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
	mu       sync.Mutex
	path     string
	ln       net.Listener
	host     Host
	closed   bool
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
	_ = os.Chmod(s.path, 0o600)
	s.ln = ln
	s.closed = false
	go s.acceptLoop(ln)
	return nil
}

// Stop closes the listener and removes the socket file.
func (s *Server) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	if s.ln != nil {
		_ = s.ln.Close()
		s.ln = nil
	}
	_ = os.Remove(s.path)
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

func (s *Server) serve(conn net.Conn) {
	defer conn.Close()
	r := bufio.NewReaderSize(conn, 64*1024)
	for {
		line, err := r.ReadBytes('\n')
		if len(line) > maxLineBytes {
			return
		}
		if len(line) > 0 {
			s.handleLine(conn, string(trimNL(line)))
		}
		if err != nil {
			return
		}
	}
}

func trimNL(b []byte) []byte {
	for len(b) > 0 && (b[len(b)-1] == '\n' || b[len(b)-1] == '\r') {
		b = b[:len(b)-1]
	}
	return b
}

func (s *Server) handleLine(conn net.Conn, line string) {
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
		s.respond(conn, Response{ID: req.ID, OK: false, Error: "No caller session."})
		return
	}
	if req.Tool == "__list__" {
		tools := ToolsForCaller(req.CallerSessionID, ToolOpts{ComputerUse: s.host.ComputerUseEnabled()})
		tools = WithBrowserTools(tools)
		if s.host != nil {
			tools = append(tools, s.host.ListExtensionAgentTools()...)
		}
		out := make([]map[string]any, 0, len(tools))
		for _, t := range tools {
			out = append(out, map[string]any{
				"name": t.Name, "description": t.Description, "inputSchema": t.InputSchema,
			})
		}
		s.respond(conn, Response{ID: req.ID, OK: true, Result: out})
		return
	}
	result, err := RunTool(s.host, req.Tool, req.CallerSessionID, req.Args)
	if err != nil {
		msg := err.Error()
		if _, ok := err.(*Error); !ok {
			msg = "Qterm could not complete that action."
		}
		s.respond(conn, Response{ID: req.ID, OK: false, Error: msg})
		return
	}
	s.respond(conn, Response{ID: req.ID, OK: true, Result: result})
}

func (s *Server) respond(conn net.Conn, resp Response) {
	raw, err := json.Marshal(resp)
	if err != nil {
		return
	}
	raw = append(raw, '\n')
	_, _ = conn.Write(raw)
}
