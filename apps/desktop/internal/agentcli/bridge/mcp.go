package bridge

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"qterm/internal/agentcli/core"
	"qterm/internal/appmode"
	"qterm/internal/control"
)

// MCPConfig is what the stdio MCP server needs to reach the app.
type MCPConfig struct {
	// BridgeURL and Token reach the HTTP bridge that serves the terminal tools.
	BridgeURL string
	Token     string
	// SessionID is the Qterm session the agent runs in (QTERM_SESSION_ID).
	SessionID string
	// ControlSocket is the app's control socket, which serves every other tool.
	ControlSocket string
}

// RunMCP serves the stdio MCP server agents are given: qterm mcp.
//
// The terminal tools are answered over the Qterm bridge HTTP API; every other
// tool (sessions, browser, computer use, extensions, bots, orchestrators, …) is
// forwarded to the app's control socket, which owns their names, schemas and
// rules. Both are offered as one tool list, filtered by what the calling
// session may use.
//
// The caller is the QTERM_SESSION_ID the app stamped into the agent's
// environment. Outside Qterm (no QTERM_SESSION_ID) there are no tools.
func RunMCP() {
	ServeMCP(os.Stdin, os.Stdout, MCPConfigFromEnv())
}

// MCPConfigFromEnv reads the MCP server's settings from its environment.
func MCPConfigFromEnv() MCPConfig {
	cfg := MCPConfig{
		BridgeURL:     envValue("QTERM_BRIDGE_URL"),
		Token:         envValue("QTERM_BRIDGE_TOKEN"),
		SessionID:     envValue("QTERM_SESSION_ID"),
		ControlSocket: envValue(control.EnvSocket),
	}
	dataDir := envValue("QTERM_DATA_DIR")
	if dataDir == "" {
		if dir, err := os.UserConfigDir(); err == nil {
			dataDir = filepath.Join(dir, appmode.DataDir)
		}
	}
	if dataDir != "" {
		if ep, err := core.ReadEndpoint(dataDir); err == nil {
			if cfg.BridgeURL == "" {
				cfg.BridgeURL = ep.URL
			}
			if cfg.Token == "" {
				cfg.Token = ep.Token
			}
		}
		if cfg.ControlSocket == "" {
			cfg.ControlSocket = filepath.Join(dataDir, control.SocketName)
		}
	}
	if cfg.BridgeURL == "" {
		cfg.BridgeURL = fmt.Sprintf("http://127.0.0.1:%d", core.DefaultPort)
	}
	return cfg
}

// envValue reads an env var, treating a placeholder an agent CLI passed
// through unexpanded ("${QTERM_SESSION_ID}") as unset.
func envValue(key string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if strings.HasPrefix(v, "${") || v == "$"+key {
		return ""
	}
	return v
}

// mcpServer is one stdio MCP session.
type mcpServer struct {
	cfg     MCPConfig
	ctl     *controlClient
	local   []map[string]any
	isLocal map[string]bool
	names   []string

	outMu sync.Mutex
	out   io.Writer
	wg    sync.WaitGroup
}

// ServeMCP runs the MCP loop over in/out until in closes.
func ServeMCP(in io.Reader, out io.Writer, cfg MCPConfig) {
	srv := &mcpServer{cfg: cfg, out: out, local: mcpTools(), isLocal: map[string]bool{}}
	for _, t := range srv.local {
		name, _ := t["name"].(string)
		srv.isLocal[name] = true
		srv.names = append(srv.names, name)
	}
	if cfg.SessionID != "" {
		srv.ctl = newControlClient(cfg.ControlSocket, cfg.SessionID)
		defer srv.ctl.close()
	}
	br := bufio.NewReaderSize(in, 64*1024)
	for {
		line, err := br.ReadBytes('\n')
		if trimmed := bytes.TrimSpace(line); len(trimmed) > 0 {
			srv.handle(trimmed)
		}
		if err != nil {
			break
		}
	}
	srv.wg.Wait()
}

func (s *mcpServer) handle(line []byte) {
	var req map[string]any
	if err := json.Unmarshal(line, &req); err != nil {
		return
	}
	id := req["id"]
	method, _ := req["method"].(string)
	params, _ := req["params"].(map[string]any)
	switch method {
	case "initialize":
		version := "2024-11-05"
		if v, ok := params["protocolVersion"].(string); ok && v != "" {
			version = v
		}
		s.result(id, map[string]any{
			"protocolVersion": version,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "qterm", "version": core.PluginVersion()},
		})
	case "notifications/initialized", "initialized":
		// no-op
	case "tools/list", "tools/call":
		if id == nil {
			return
		}
		// Off the read loop: a forwarded call (wait_session) can take a while,
		// and calls may arrive in parallel.
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			if method == "tools/list" {
				s.result(id, map[string]any{"tools": s.listTools()})
				return
			}
			name, _ := params["name"].(string)
			args, _ := params["arguments"].(map[string]any)
			text, isErr := s.callTool(name, args)
			res := map[string]any{"content": []any{map[string]any{"type": "text", "text": text}}}
			if isErr {
				res["isError"] = true
			}
			s.result(id, res)
		}()
	case "ping":
		if id != nil {
			s.result(id, map[string]any{})
		}
	default:
		if id != nil {
			s.error(id, -32601, "method not found: "+method)
		}
	}
}

// listTools merges the bridge's own tools with the app's, without duplicate
// names, keeping only what the caller may use.
func (s *mcpServer) listTools() []map[string]any {
	if s.ctl == nil {
		return []map[string]any{}
	}
	out := make([]map[string]any, 0, len(s.local)+64)
	allowed, ok := s.ctl.allowed(s.names)
	for _, t := range s.local {
		name, _ := t["name"].(string)
		// The app can't be asked: offer the bridge tools as before.
		if !ok || allowed[name] {
			out = append(out, t)
		}
	}
	for _, t := range s.ctl.listTools() {
		name, _ := t["name"].(string)
		if name == "" || s.isLocal[name] {
			continue
		}
		out = append(out, t)
	}
	return out
}

// callTool runs one tool: the bridge's own over HTTP, anything else on the
// control socket. Returns the text for the agent and whether it is an error.
func (s *mcpServer) callTool(name string, args map[string]any) (string, bool) {
	if s.ctl == nil {
		return "Qterm MCP only works inside a Qterm terminal pane (QTERM_SESSION_ID missing).", true
	}
	if strings.TrimSpace(name) == "" {
		return "No tool name given.", true
	}
	if s.isLocal[name] {
		if allowed, ok := s.ctl.allowed([]string{name}); ok && !allowed[name] {
			return fmt.Sprintf("%q is not available to this session.", name), true
		}
		text, err := callTool(s.cfg.BridgeURL, s.cfg.Token, s.cfg.SessionID, name, args)
		if err != nil {
			return err.Error(), true
		}
		return text, false
	}
	reply := s.ctl.call(name, args)
	if !reply.OK {
		return reply.Error, true
	}
	return resultText(reply.Result), false
}

// resultText renders a tool result for the agent: strings as they are,
// anything else as indented JSON.
func resultText(raw json.RawMessage) string {
	if len(raw) == 0 {
		return "null"
	}
	var str string
	if json.Unmarshal(raw, &str) == nil {
		return str
	}
	var v any
	if json.Unmarshal(raw, &v) != nil {
		return string(raw)
	}
	pretty, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return string(raw)
	}
	return string(pretty)
}

func (s *mcpServer) write(msg map[string]any) {
	b, _ := json.Marshal(msg)
	b = append(b, '\n')
	s.outMu.Lock()
	defer s.outMu.Unlock()
	_, _ = s.out.Write(b)
}

func (s *mcpServer) result(id any, result any) {
	s.write(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
}

func (s *mcpServer) error(id any, code int, message string) {
	s.write(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"error":   map[string]any{"code": code, "message": message},
	})
}

func mcpTools() []map[string]any {
	return []map[string]any{
		tool("get_terminal_id", "Return the Qterm terminal id for THIS agent pane (id, name, projectId, cwd). Call this first, then pass id on rename/create/focus. Do not guess from UI focus.", map[string]any{
			"type":       "object",
			"properties": map[string]any{},
		}),
		tool("create_terminal", "Create a new terminal in Qterm. Omit projectId/cwd to create in the same project as this agent.", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"projectId": map[string]any{"type": "string", "description": "Qterm project id from list_projects / get_terminal_id"},
				"name":      map[string]any{"type": "string"},
				"cwd":       map[string]any{"type": "string"},
			},
		}),
		tool("rename_terminal", "Rename a Qterm terminal. Prefer id from get_terminal_id. NEVER use printf/OSC.", map[string]any{
			"type":     "object",
			"required": []any{"name"},
			"properties": map[string]any{
				"id":         map[string]any{"type": "string", "description": "Terminal id from get_terminal_id"},
				"terminalId": map[string]any{"type": "string", "description": "Alias for id"},
				"name":       map[string]any{"type": "string"},
			},
		}),
		tool("list_terminals", "List Qterm terminals", map[string]any{"type": "object", "properties": map[string]any{}}),
		tool("focus_terminal", "Focus a Qterm terminal pane", map[string]any{
			"type":     "object",
			"required": []any{"id"},
			"properties": map[string]any{
				"id":         map[string]any{"type": "string"},
				"terminalId": map[string]any{"type": "string"},
			},
		}),
		tool("split_terminal", "Split a Qterm pane and create a sibling terminal. direction is right or down. Omit id to split THIS agent pane.", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"id":         map[string]any{"type": "string", "description": "Terminal id from get_terminal_id"},
				"terminalId": map[string]any{"type": "string"},
				"direction":  map[string]any{"type": "string", "description": "right or down"},
				"name":       map[string]any{"type": "string"},
			},
		}),
		tool("write_terminal", "Type text into a Qterm terminal. Set submit true to press Return. Omit id to write to THIS agent pane.", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"id":         map[string]any{"type": "string"},
				"terminalId": map[string]any{"type": "string"},
				"data":       map[string]any{"type": "string"},
				"text":       map[string]any{"type": "string", "description": "Alias for data"},
				"submit":     map[string]any{"type": "boolean"},
			},
		}),
		tool("notify_user", "Ring attention on a pane, show a macOS notification, and optionally bring Qterm forward (focus defaults true).", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"title":   map[string]any{"type": "string"},
				"body":    map[string]any{"type": "string"},
				"message": map[string]any{"type": "string", "description": "Alias for body."},
				"id":      map[string]any{"type": "string"},
				"focus":   map[string]any{"type": "boolean", "description": "Bring Qterm forward and focus the pane. Default true."},
			},
		}),
		tool("jump_unread", "Focus the most recent terminal that needs attention (needs-input / notify).", map[string]any{
			"type":       "object",
			"properties": map[string]any{},
		}),
		tool("list_unread", "List terminals waiting for attention with their notice text.", map[string]any{
			"type":       "object",
			"properties": map[string]any{},
		}),
		tool("open_in_ide", "Open a folder in the user's default IDE. Omit path to open this terminal's cwd.", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"path":       map[string]any{"type": "string"},
				"id":         map[string]any{"type": "string"},
				"terminalId": map[string]any{"type": "string"},
			},
		}),
		tool("create_project", "Add a project folder to Qterm", map[string]any{
			"type":     "object",
			"required": []any{"path"},
			"properties": map[string]any{
				"path": map[string]any{"type": "string"},
				"name": map[string]any{"type": "string"},
			},
		}),
		tool("rename_project", "Rename a Qterm project", map[string]any{
			"type":     "object",
			"required": []any{"id", "name"},
			"properties": map[string]any{
				"id":   map[string]any{"type": "string"},
				"name": map[string]any{"type": "string"},
			},
		}),
		tool("delete_project", "Remove a project from Qterm and stop its sessions (keeps files on disk).", map[string]any{
			"type": "object",
			"properties": map[string]any{
				"id":        map[string]any{"type": "string", "description": "Project id from list_projects"},
				"projectId": map[string]any{"type": "string", "description": "Alias for id"},
			},
		}),
		tool("list_projects", "List Qterm projects", map[string]any{"type": "object", "properties": map[string]any{}}),
		tool("set_theme", "Change Qterm theme (system|dark|light)", map[string]any{
			"type":     "object",
			"required": []any{"theme"},
			"properties": map[string]any{
				"theme": map[string]any{"type": "string"},
			},
		}),
		tool("get_theme", "Get current Qterm theme", map[string]any{"type": "object", "properties": map[string]any{}}),
	}
}

func tool(name, desc string, schema map[string]any) map[string]any {
	return map[string]any{
		"name":        name,
		"description": desc,
		"inputSchema": schema,
	}
}

func argString(args map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := args[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func callTool(base, token, terminalHint, name string, args map[string]any) (string, error) {
	if args == nil {
		args = map[string]any{}
	}
	var method, path string
	var body any
	switch name {
	case "get_terminal_id":
		method, path = http.MethodGet, "/v1/tools/terminals/self"
	case "list_terminals":
		method, path = http.MethodGet, "/v1/tools/terminals"
	case "create_terminal":
		method, path, body = http.MethodPost, "/v1/tools/terminals", args
	case "rename_terminal":
		id := argString(args, "id", "terminalId")
		if id == "" {
			id = "focused"
		}
		method, path, body = http.MethodPost, "/v1/tools/terminals/"+id+"/rename", map[string]any{"name": args["name"]}
	case "focus_terminal":
		id := argString(args, "id", "terminalId")
		method, path = http.MethodPost, "/v1/tools/terminals/"+id+"/focus"
		body = map[string]any{}
	case "split_terminal":
		id := argString(args, "id", "terminalId")
		if id == "" {
			id = "focused"
		}
		method, path, body = http.MethodPost, "/v1/tools/terminals/"+id+"/split", args
	case "write_terminal":
		id := argString(args, "id", "terminalId")
		if id == "" {
			id = "focused"
		}
		method, path, body = http.MethodPost, "/v1/tools/terminals/"+id+"/write", args
	case "notify_user":
		if args["focus"] == nil {
			args["focus"] = true
		}
		method, path, body = http.MethodPost, "/v1/tools/notify", args
	case "jump_unread":
		method, path, body = http.MethodPost, "/v1/tools/jump-unread", map[string]any{}
	case "list_unread":
		method, path = http.MethodGet, "/v1/tools/unread"
	case "open_in_ide":
		method, path, body = http.MethodPost, "/v1/tools/open-ide", args
	case "list_projects":
		method, path = http.MethodGet, "/v1/tools/projects"
	case "create_project":
		method, path, body = http.MethodPost, "/v1/tools/projects", args
	case "rename_project":
		id := argString(args, "id")
		method, path, body = http.MethodPost, "/v1/tools/projects/"+id+"/rename", map[string]any{"name": args["name"]}
	case "delete_project":
		id := argString(args, "id", "projectId")
		if id == "" {
			return "", fmt.Errorf("project id is required")
		}
		method, path, body = http.MethodPost, "/v1/tools/projects/"+id+"/delete", map[string]any{}
	case "get_theme":
		method, path = http.MethodGet, "/v1/tools/theme"
	case "set_theme":
		method, path, body = http.MethodPost, "/v1/tools/theme", args
	default:
		return "", fmt.Errorf("unknown tool %s", name)
	}

	var rdr io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rdr = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, strings.TrimRight(base, "/")+path, rdr)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	// Prefer explicit arg, else PTY-inherited QTERM_SESSION_ID.
	hint := argString(args, "id", "terminalId")
	if hint == "" || hint == "focused" {
		hint = terminalHint
	}
	if hint != "" && hint != "focused" {
		req.Header.Set("X-Qterm-Terminal-Id", hint)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("Qterm is not running or bridge unreachable: %w", err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	if res.StatusCode >= 300 {
		return "", fmt.Errorf("bridge error: %s", string(out))
	}
	return string(out), nil
}
