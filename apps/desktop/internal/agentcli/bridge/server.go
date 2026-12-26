package bridge

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"

	"github.com/google/uuid"
)

// ControlAPI is implemented by the app for MCP/HTTP tool calls.
type ControlAPI interface {
	CreateTerminal(projectID, name, cwd string) (map[string]any, error)
	RenameTerminal(id, name string) error
	ListTerminals() ([]map[string]any, error)
	GetTerminal(id string) (map[string]any, error)
	CreateProject(path, name string) (map[string]any, error)
	RenameProject(id, name string) error
	DeleteProject(id string) error
	ListProjects() ([]map[string]any, error)
	SetTheme(theme string) error
	GetTheme() string
	FocusSession(id string) error
	SplitTerminal(id, direction, name string) (map[string]any, error)
	WriteTerminal(id, data string, submit bool) error
	NotifyUser(title, body, sessionID string, focus bool) error
	OpenPathInIDE(path, sessionID string) error
	ListUnread() ([]map[string]any, error)
	JumpUnread() (map[string]any, error)
}

// Server is the local HTTP hook + tools bridge.
type Server struct {
	dataDir  string
	token    string
	port     int
	onIntent func(core.Intent)
	api      ControlAPI
	run      string // this run of the app, see core.EnvRun

	http *http.Server
	seq  atomic.Uint64
}

func NewServer(dataDir string, onIntent func(core.Intent), api ControlAPI) (*Server, error) {
	token, err := core.LoadOrCreateToken(dataDir)
	if err != nil {
		return nil, err
	}
	run := uuid.NewString()
	// Every agent started from here on inherits it.
	if err := os.Setenv(core.EnvRun, run); err != nil {
		return nil, err
	}
	return &Server{
		run:      run,
		dataDir:  dataDir,
		token:    token,
		port:     core.DefaultPort,
		onIntent: onIntent,
		api:      api,
	}, nil
}

func (s *Server) Start() error {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/v1/hooks/", s.auth(s.handleSourceHook))
	mux.HandleFunc("/v1/tools/", s.auth(s.handleTools))

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", s.port))
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			return err
		}
		s.port = ln.Addr().(*net.TCPAddr).Port
	}
	if err := core.WriteEndpoint(s.dataDir, s.port, s.token); err != nil {
		_ = ln.Close()
		return err
	}

	s.http = &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() { _ = s.http.Serve(ln) }()
	return nil
}

func (s *Server) Stop(ctx context.Context) error {
	if s.http == nil {
		return nil
	}
	return s.http.Shutdown(ctx)
}

func (s *Server) Port() int     { return s.port }
func (s *Server) Token() string { return s.token }
func (s *Server) BaseURL() string {
	return fmt.Sprintf("http://127.0.0.1:%d", s.port)
}

func (s *Server) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		token := strings.TrimPrefix(auth, "Bearer ")
		if token == "" {
			token = r.Header.Get("X-Qterm-Token")
		}
		if subtle.ConstantTimeCompare([]byte(token), []byte(s.token)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next(w, r)
	}
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"ok":true,"service":"qterm-agent-bridge"}`))
}

// fillEvent names the event for an agent whose payload doesn't.
func fillEvent(raw map[string]any, event string) {
	if event = strings.TrimSpace(event); event == "" {
		return
	}
	if core.FirstString(raw, "hook_event_name", "hookEventName", "event") == "" {
		raw["hook_event_name"] = event
	}
}

func (s *Server) handleSourceHook(w http.ResponseWriter, r *http.Request) {
	source := strings.Trim(strings.TrimPrefix(r.URL.Path, "/v1/hooks/"), "/")
	if source == "" || strings.Contains(source, "/") {
		http.NotFound(w, r)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		http.Error(w, "bad body", http.StatusBadRequest)
		return
	}
	var raw map[string]any
	if len(body) > 0 {
		if err := json.Unmarshal(body, &raw); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
	}
	if raw == nil {
		raw = map[string]any{}
	}
	fillEvent(raw, r.Header.Get("X-Qterm-Event"))

	qtermID := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id"))
	if qtermID == "" {
		qtermID = core.FirstString(raw, "qterm_terminal_id", "QTERM_SESSION_ID")
	}
	if qtermID == "" {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
		return
	}
	// An agent of the app's last run, still saying goodbye. The session it names
	// has moved on, and its end would clear what that one is resumed by.
	if run := strings.TrimSpace(r.Header.Get("X-Qterm-Run")); run != "" && run != s.run {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
		return
	}
	projectHint := strings.TrimSpace(r.Header.Get("X-Qterm-Project-Id"))

	var intents []core.Intent
	if a, ok := agentcli.FindBySource(source); ok {
		intents = a.MapHook(raw)
	} else {
		intents = core.ParseHook(core.ParseInput{
			Source:    source,
			Title:     source,
			Event:     core.FirstString(raw, "hook_event_name", "hookEventName", "event", "name"),
			SessionID: core.FirstString(raw, "session_id", "sessionId"),
			Cwd:       core.FirstString(raw, "cwd", "Cwd"),
			Raw:       raw,
		})
	}
	for i := range intents {
		intents[i].ID = fmt.Sprintf("%s-%d", intents[i].HookID, s.seq.Add(1))
		intents[i].TerminalID = qtermID
		if projectHint != "" {
			if intents[i].Payload == nil {
				intents[i].Payload = map[string]any{}
			}
			intents[i].Payload["projectId"] = projectHint
		}
		if s.onIntent != nil {
			s.onIntent(intents[i])
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{}`))
}

func (s *Server) handleTools(w http.ResponseWriter, r *http.Request) {
	if s.api == nil {
		http.Error(w, "api unavailable", http.StatusServiceUnavailable)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	path := strings.TrimPrefix(r.URL.Path, "/v1/tools/")
	switch {
	case path == "terminals" && r.Method == http.MethodGet:
		list, err := s.api.ListTerminals()
		writeHTTPJSON(w, list, err)
	case path == "terminals/self" && r.Method == http.MethodGet:
		hint := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id"))
		out, err := s.api.GetTerminal(hint)
		writeHTTPJSON(w, out, err)
	case path == "terminals" && r.Method == http.MethodPost:
		var req struct {
			ProjectID string `json:"projectId"`
			Name      string `json:"name"`
			Cwd       string `json:"cwd"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		out, err := s.api.CreateTerminal(req.ProjectID, req.Name, req.Cwd)
		writeHTTPJSON(w, out, err)
	case path == "terminals/rename" && r.Method == http.MethodPost:
		var req struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.RenameTerminal(req.ID, req.Name))
	case strings.HasPrefix(path, "terminals/") && strings.HasSuffix(path, "/rename") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "terminals/"), "/rename")
		var req struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		if id == "" || id == "focused" || id == "current" || id == "." {
			if hint := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id")); hint != "" {
				id = hint
			}
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.RenameTerminal(id, req.Name))
	case strings.HasPrefix(path, "terminals/") && strings.HasSuffix(path, "/focus") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "terminals/"), "/focus")
		if id == "" || id == "focused" || id == "current" || id == "." {
			if hint := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id")); hint != "" {
				id = hint
			}
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.FocusSession(id))
	case strings.HasPrefix(path, "terminals/") && strings.HasSuffix(path, "/split") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "terminals/"), "/split")
		if id == "" || id == "focused" || id == "current" || id == "." {
			if hint := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id")); hint != "" {
				id = hint
			}
		}
		var req struct {
			Direction string `json:"direction"`
			Name      string `json:"name"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		out, err := s.api.SplitTerminal(id, req.Direction, req.Name)
		writeHTTPJSON(w, out, err)
	case strings.HasPrefix(path, "terminals/") && strings.HasSuffix(path, "/write") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "terminals/"), "/write")
		if id == "" || id == "focused" || id == "current" || id == "." {
			if hint := strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id")); hint != "" {
				id = hint
			}
		}
		var req struct {
			Data   string `json:"data"`
			Text   string `json:"text"`
			Submit bool   `json:"submit"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		data := req.Data
		if data == "" {
			data = req.Text
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.WriteTerminal(id, data, req.Submit))
	case path == "notify" && r.Method == http.MethodPost:
		var req struct {
			Title   string `json:"title"`
			Body    string `json:"body"`
			Message string `json:"message"`
			ID      string `json:"id"`
			Focus   *bool  `json:"focus"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		if strings.TrimSpace(req.Body) == "" {
			req.Body = req.Message
		}
		if req.ID == "" {
			req.ID = strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id"))
		}
		focus := false
		if req.Focus != nil {
			focus = *req.Focus
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.NotifyUser(req.Title, req.Body, req.ID, focus))
	case path == "unread" && r.Method == http.MethodGet:
		list, err := s.api.ListUnread()
		writeHTTPJSON(w, list, err)
	case path == "jump-unread" && r.Method == http.MethodPost:
		out, err := s.api.JumpUnread()
		writeHTTPJSON(w, out, err)
	case path == "open-ide" && r.Method == http.MethodPost:
		var req struct {
			Path string `json:"path"`
			ID   string `json:"id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if req.ID == "" {
			req.ID = strings.TrimSpace(r.Header.Get("X-Qterm-Terminal-Id"))
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.OpenPathInIDE(req.Path, req.ID))
	case path == "projects" && r.Method == http.MethodGet:
		list, err := s.api.ListProjects()
		writeHTTPJSON(w, list, err)
	case path == "projects" && r.Method == http.MethodPost:
		var req struct {
			Path string `json:"path"`
			Name string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		out, err := s.api.CreateProject(req.Path, req.Name)
		writeHTTPJSON(w, out, err)
	case strings.HasPrefix(path, "projects/") && strings.HasSuffix(path, "/rename") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "projects/"), "/rename")
		var req struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.RenameProject(id, req.Name))
	case strings.HasPrefix(path, "projects/") && strings.HasSuffix(path, "/delete") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(path, "projects/"), "/delete")
		writeHTTPJSON(w, map[string]any{"ok": true, "deleted": id}, s.api.DeleteProject(id))
	case strings.HasPrefix(path, "projects/") && !strings.Contains(strings.TrimPrefix(path, "projects/"), "/") && r.Method == http.MethodDelete:
		id := strings.TrimPrefix(path, "projects/")
		writeHTTPJSON(w, map[string]any{"ok": true, "deleted": id}, s.api.DeleteProject(id))
	case path == "theme" && r.Method == http.MethodGet:
		writeHTTPJSON(w, map[string]any{"theme": s.api.GetTheme()}, nil)
	case path == "theme" && r.Method == http.MethodPost:
		var req struct {
			Theme string `json:"theme"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		writeHTTPJSON(w, map[string]any{"ok": true}, s.api.SetTheme(req.Theme))
	default:
		http.NotFound(w, r)
	}
}

func writeHTTPJSON(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": err.Error()})
		return
	}
	_ = json.NewEncoder(w).Encode(v)
}
