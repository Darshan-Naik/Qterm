package bridge

import (
	"bufio"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/control"
)

// mcpPipe drives ServeMCP over in-memory pipes.
type mcpPipe struct {
	t       *testing.T
	in      *io.PipeWriter
	replies chan map[string]any
	done    chan struct{}
}

func startMCP(t *testing.T, cfg MCPConfig) *mcpPipe {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	p := &mcpPipe{t: t, in: inW, replies: make(chan map[string]any, 16), done: make(chan struct{})}
	go func() {
		ServeMCP(inR, outW, cfg)
		_ = outW.Close()
		close(p.done)
	}()
	go func() {
		r := bufio.NewReader(outR)
		for {
			line, err := r.ReadBytes('\n')
			if len(line) > 0 {
				var msg map[string]any
				if json.Unmarshal(line, &msg) == nil {
					p.replies <- msg
				}
			}
			if err != nil {
				return
			}
		}
	}()
	t.Cleanup(func() {
		_ = inW.Close()
		select {
		case <-p.done:
		case <-time.After(3 * time.Second):
			t.Error("ServeMCP did not exit after stdin closed")
		}
	})
	return p
}

func (p *mcpPipe) send(msg map[string]any) {
	p.t.Helper()
	raw, _ := json.Marshal(msg)
	if _, err := p.in.Write(append(raw, '\n')); err != nil {
		p.t.Fatal(err)
	}
}

// reply waits for the response with the given id (replies may arrive out of order).
func (p *mcpPipe) reply(id float64) map[string]any {
	p.t.Helper()
	deadline := time.After(5 * time.Second)
	var held []map[string]any
	defer func() {
		for _, m := range held {
			p.replies <- m
		}
	}()
	for {
		select {
		case msg := <-p.replies:
			if got, _ := msg["id"].(float64); got == id {
				return msg
			}
			held = append(held, msg)
		case <-deadline:
			p.t.Fatalf("no reply for id %v", id)
			return nil
		}
	}
}

func toolNames(t *testing.T, msg map[string]any) []string {
	t.Helper()
	res, _ := msg["result"].(map[string]any)
	list, _ := res["tools"].([]any)
	out := make([]string, 0, len(list))
	for _, item := range list {
		m, _ := item.(map[string]any)
		name, _ := m["name"].(string)
		out = append(out, name)
	}
	return out
}

func callText(msg map[string]any) (string, bool) {
	res, _ := msg["result"].(map[string]any)
	content, _ := res["content"].([]any)
	isErr, _ := res["isError"].(bool)
	if len(content) == 0 {
		return "", isErr
	}
	first, _ := content[0].(map[string]any)
	text, _ := first["text"].(string)
	return text, isErr
}

func tempSocket(t *testing.T) string {
	t.Helper()
	dir, err := os.MkdirTemp("/tmp", "qmcp")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	return dir
}

// fakeControl is a hand-rolled control socket recording what it was sent.
type fakeControl struct {
	mu   sync.Mutex
	reqs []control.Request
}

func (f *fakeControl) serve(t *testing.T, path string) {
	t.Helper()
	ln, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func(conn net.Conn) {
				defer conn.Close()
				r := bufio.NewReader(conn)
				for {
					line, err := r.ReadBytes('\n')
					if err != nil {
						return
					}
					var req control.Request
					if json.Unmarshal(line, &req) != nil {
						continue
					}
					f.mu.Lock()
					f.reqs = append(f.reqs, req)
					f.mu.Unlock()
					resp := control.Response{ID: req.ID, OK: true}
					switch req.Tool {
					case "__list__":
						resp.Result = []map[string]any{
							{"name": "list_projects", "description": "dup", "inputSchema": map[string]any{"type": "object"}},
							{"name": "browser_open", "description": "open", "inputSchema": map[string]any{"type": "object"}},
						}
					case "__allowed__":
						resp.Result = []string{"get_terminal_id", "list_projects"}
					case "browser_open":
						resp.Result = map[string]any{"tabId": "t1"}
					default:
						resp.OK, resp.Error = false, "nope"
					}
					raw, _ := json.Marshal(resp)
					_, _ = conn.Write(append(raw, '\n'))
				}
			}(conn)
		}
	}()
}

func TestServeMCP_ForwardsToControlSocket(t *testing.T) {
	sock := filepath.Join(tempSocket(t), "agent-control.sock")
	fake := &fakeControl{}
	fake.serve(t, sock)

	p := startMCP(t, MCPConfig{SessionID: "sess-1", ControlSocket: sock, BridgeURL: "http://127.0.0.1:1"})
	p.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": map[string]any{"protocolVersion": "2025-06-18"}})
	if res, _ := p.reply(1)["result"].(map[string]any); res["protocolVersion"] != "2025-06-18" || res["instructions"] != control.Guide() {
		t.Fatalf("initialize %v", res)
	} else if about, _ := res["instructions"].(string); !strings.Contains(about, "delegate_task") {
		t.Fatalf("not told of the app: %q", about)
	}

	p.send(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
	names := toolNames(t, p.reply(2))
	count := map[string]int{}
	for _, n := range names {
		count[n]++
	}
	// Bridge tools filtered by __allowed__, app tools merged in, no duplicates.
	if count["get_terminal_id"] != 1 || count["list_projects"] != 1 || count["browser_open"] != 1 {
		t.Fatalf("tools %v", names)
	}
	if count["focus_terminal"] != 0 {
		t.Fatalf("disallowed bridge tool listed: %v", names)
	}

	p.send(map[string]any{"jsonrpc": "2.0", "id": 3, "method": "tools/call",
		"params": map[string]any{"name": "browser_open", "arguments": map[string]any{"url": "https://example.com"}}})
	text, isErr := callText(p.reply(3))
	if isErr || !strings.Contains(text, `"tabId": "t1"`) {
		t.Fatalf("forwarded call: %q err=%v", text, isErr)
	}

	// A disallowed bridge tool is refused before reaching the bridge.
	p.send(map[string]any{"jsonrpc": "2.0", "id": 4, "method": "tools/call",
		"params": map[string]any{"name": "focus_terminal", "arguments": map[string]any{"id": "t9"}}})
	if text, isErr := callText(p.reply(4)); !isErr || !strings.Contains(text, "not available") {
		t.Fatalf("focus_terminal should be refused: %q", text)
	}

	fake.mu.Lock()
	defer fake.mu.Unlock()
	var forwarded *control.Request
	for i := range fake.reqs {
		if fake.reqs[i].CallerSessionID != "sess-1" {
			t.Fatalf("request without caller: %+v", fake.reqs[i])
		}
		if fake.reqs[i].Tool == "browser_open" {
			forwarded = &fake.reqs[i]
		}
	}
	if forwarded == nil || forwarded.Args["url"] != "https://example.com" {
		t.Fatalf("browser_open not forwarded: %+v", fake.reqs)
	}
}

func TestServeMCP_AppNotRunning(t *testing.T) {
	sock := filepath.Join(tempSocket(t), "missing.sock")
	bridge := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"id":"sess-1"}`))
	}))
	defer bridge.Close()

	p := startMCP(t, MCPConfig{SessionID: "sess-1", ControlSocket: sock, BridgeURL: bridge.URL})
	p.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
	names := toolNames(t, p.reply(1))
	// The app can't be asked: the bridge's own tools still show, nothing else.
	if len(names) != len(mcpTools()) {
		t.Fatalf("tools %v", names)
	}
	p.send(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/call",
		"params": map[string]any{"name": "spawn_session", "arguments": map[string]any{}}})
	if text, isErr := callText(p.reply(2)); !isErr || text != "Qterm is not running." {
		t.Fatalf("got %q err=%v", text, isErr)
	}
	p.send(map[string]any{"jsonrpc": "2.0", "id": 3, "method": "tools/call",
		"params": map[string]any{"name": "get_terminal_id", "arguments": map[string]any{}}})
	if text, isErr := callText(p.reply(3)); isErr || !strings.Contains(text, "sess-1") {
		t.Fatalf("bridge tool: %q err=%v", text, isErr)
	}
}

func TestServeMCP_OutsideQterm(t *testing.T) {
	p := startMCP(t, MCPConfig{})
	p.send(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
	if names := toolNames(t, p.reply(1)); len(names) != 0 {
		t.Fatalf("tools outside Qterm: %v", names)
	}
	p.send(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/call",
		"params": map[string]any{"name": "list_projects"}})
	if _, isErr := callText(p.reply(2)); !isErr {
		t.Fatal("call outside Qterm should fail")
	}
}

func TestEnvValueIgnoresPlaceholders(t *testing.T) {
	t.Setenv("QTERM_SESSION_ID", "${QTERM_SESSION_ID}")
	if v := envValue("QTERM_SESSION_ID"); v != "" {
		t.Fatalf("got %q", v)
	}
	t.Setenv("QTERM_SESSION_ID", "$QTERM_SESSION_ID")
	if v := envValue("QTERM_SESSION_ID"); v != "" {
		t.Fatalf("got %q", v)
	}
	t.Setenv("QTERM_SESSION_ID", " abc ")
	if v := envValue("QTERM_SESSION_ID"); v != "abc" {
		t.Fatalf("got %q", v)
	}
}

func TestMCPConfigFromEnvDerivesSocket(t *testing.T) {
	dir := t.TempDir()
	t.Setenv(control.EnvSocket, "")
	t.Setenv("QTERM_DATA_DIR", dir)
	if got := MCPConfigFromEnv().ControlSocket; got != filepath.Join(dir, control.SocketName) {
		t.Fatalf("socket %q", got)
	}
	t.Setenv(control.EnvSocket, "/tmp/x.sock")
	if got := MCPConfigFromEnv().ControlSocket; got != "/tmp/x.sock" {
		t.Fatalf("socket %q", got)
	}
}
