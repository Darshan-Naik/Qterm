package lsp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type LaunchSpec struct {
	Command string
	Args    []string
	Env     []string
	Init    interface{}
}

type Connection struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	stdout *bufio.Reader
	cancel context.CancelFunc

	mu      sync.Mutex
	nextID  int64
	pending map[int64]chan rpcResult
	ready   atomic.Bool

	onDiagnostics func(uri string, diags []interface{})
	onExit        func()
}

type rpcResult struct {
	result json.RawMessage
	err    error
}

type rpcMessage struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      *flexibleID     `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type flexibleID struct {
	n *int64
	s *string
}

func (id *flexibleID) UnmarshalJSON(b []byte) error {
	b = bytes.TrimSpace(b)
	if len(b) == 0 || string(b) == "null" {
		return nil
	}
	if b[0] == '"' {
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		id.s = &s
		return nil
	}
	var n int64
	if err := json.Unmarshal(b, &n); err != nil {
		return err
	}
	id.n = &n
	return nil
}

func (id flexibleID) MarshalJSON() ([]byte, error) {
	if id.s != nil {
		return json.Marshal(*id.s)
	}
	if id.n != nil {
		return json.Marshal(*id.n)
	}
	return []byte("null"), nil
}

func startConnection(projectPath string, launch LaunchSpec, onDiag func(string, []interface{}), onExit func()) (*Connection, error) {
	ctx, cancel := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, launch.Command, launch.Args...)
	cmd.Dir = projectPath
	env := os.Environ()
	env = append(env, launch.Env...)
	cmd.Env = env

	stdin, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return nil, err
	}
	cmd.Stderr = io.Discard

	if err := cmd.Start(); err != nil {
		cancel()
		return nil, err
	}

	c := &Connection{
		cmd:           cmd,
		stdin:         stdin,
		stdout:        bufio.NewReader(stdout),
		cancel:        cancel,
		pending:       map[int64]chan rpcResult{},
		onDiagnostics: onDiag,
		onExit:        onExit,
	}
	go c.readLoop()
	go func() {
		_ = cmd.Wait()
		c.ready.Store(false)
		if c.onExit != nil {
			c.onExit()
		}
	}()

	rootURI := pathToURI(projectPath)
	_, err = c.Request("initialize", map[string]interface{}{
		"processId": os.Getpid(),
		"rootUri":   rootURI,
		"rootPath":  projectPath,
		"capabilities": map[string]interface{}{
			"textDocument": map[string]interface{}{
				"synchronization": map[string]interface{}{"didSave": true},
				"definition":      map[string]interface{}{"linkSupport": true},
				"hover":           map[string]interface{}{"contentFormat": []string{"markdown", "plaintext"}},
				"references":      map[string]interface{}{},
				"documentSymbol":  map[string]interface{}{"hierarchicalDocumentSymbolSupport": true},
				"completion":      map[string]interface{}{},
				"publishDiagnostics": map[string]interface{}{
					"relatedInformation": true,
				},
			},
			"workspace": map[string]interface{}{
				"workspaceFolders": true,
				"configuration":    true,
			},
		},
		"initializationOptions": launch.Init,
		"workspaceFolders": []map[string]string{
			{"uri": rootURI, "name": "root"},
		},
	})
	if err != nil {
		_ = c.Dispose()
		return nil, err
	}
	_ = c.Notify("initialized", map[string]interface{}{})
	c.ready.Store(true)
	return c, nil
}

func (c *Connection) IsReady() bool { return c.ready.Load() }

func (c *Connection) Request(method string, params interface{}) (json.RawMessage, error) {
	id := atomic.AddInt64(&c.nextID, 1)
	ch := make(chan rpcResult, 1)
	c.mu.Lock()
	c.pending[id] = ch
	c.mu.Unlock()

	msg := map[string]interface{}{
		"jsonrpc": "2.0",
		"id":      id,
		"method":  method,
		"params":  params,
	}
	if err := c.write(msg); err != nil {
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
		return nil, err
	}

	select {
	case res := <-ch:
		return res.result, res.err
	case <-time.After(30 * time.Second):
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
		return nil, fmt.Errorf("LSP request timed out: %s", method)
	}
}

func (c *Connection) Notify(method string, params interface{}) error {
	return c.write(map[string]interface{}{
		"jsonrpc": "2.0",
		"method":  method,
		"params":  params,
	})
}

func (c *Connection) Dispose() error {
	c.ready.Store(false)
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	done := make(chan struct{})
	go func() {
		_, _ = c.Request("shutdown", nil)
		_ = c.Notify("exit", nil)
		close(done)
	}()
	select {
	case <-done:
	case <-ctx.Done():
	}
	c.cancel()
	if c.cmd != nil && c.cmd.Process != nil {
		_ = c.cmd.Process.Kill()
	}
	return nil
}

func (c *Connection) write(v interface{}) error {
	body, err := json.Marshal(v)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	header := fmt.Sprintf("Content-Length: %d\r\n\r\n", len(body))
	if _, err := io.WriteString(c.stdin, header); err != nil {
		return err
	}
	_, err = c.stdin.Write(body)
	return err
}

func (c *Connection) readLoop() {
	for {
		msg, err := c.readMessage()
		if err != nil {
			return
		}
		if msg.Method != "" && msg.ID == nil {
			c.handleNotification(msg)
			continue
		}
		if msg.Method != "" && msg.ID != nil {
			c.handleServerRequest(msg)
			continue
		}
		if msg.ID != nil && msg.ID.n != nil {
			c.mu.Lock()
			ch := c.pending[*msg.ID.n]
			delete(c.pending, *msg.ID.n)
			c.mu.Unlock()
			if ch == nil {
				continue
			}
			if msg.Error != nil {
				ch <- rpcResult{err: fmt.Errorf("%s", msg.Error.Message)}
			} else {
				ch <- rpcResult{result: msg.Result}
			}
		}
	}
}

func (c *Connection) handleNotification(msg rpcMessage) {
	switch msg.Method {
	case "textDocument/publishDiagnostics":
		var p struct {
			URI         string        `json:"uri"`
			Diagnostics []interface{} `json:"diagnostics"`
		}
		if json.Unmarshal(msg.Params, &p) == nil && c.onDiagnostics != nil {
			c.onDiagnostics(p.URI, p.Diagnostics)
		}
	}
}

func (c *Connection) handleServerRequest(msg rpcMessage) {
	var result interface{}
	switch msg.Method {
	case "workspace/configuration":
		var p struct {
			Items []interface{} `json:"items"`
		}
		_ = json.Unmarshal(msg.Params, &p)
		arr := make([]interface{}, len(p.Items))
		result = arr
	case "client/registerCapability", "client/unregisterCapability", "window/workDoneProgress/create":
		result = nil
	case "workspace/applyEdit":
		result = map[string]bool{"applied": false}
	default:
		result = nil
	}
	_ = c.write(map[string]interface{}{
		"jsonrpc": "2.0",
		"id":      msg.ID,
		"result":  result,
	})
}

func (c *Connection) readMessage() (rpcMessage, error) {
	var contentLength int
	for {
		line, err := c.stdout.ReadString('\n')
		if err != nil {
			return rpcMessage{}, err
		}
		line = strings.TrimRight(line, "\r\n")
		if line == "" {
			break
		}
		if strings.HasPrefix(strings.ToLower(line), "content-length:") {
			n, err := strconv.Atoi(strings.TrimSpace(line[len("Content-Length:"):]))
			if err != nil {
				return rpcMessage{}, err
			}
			contentLength = n
		}
	}
	if contentLength <= 0 {
		return rpcMessage{}, fmt.Errorf("missing Content-Length")
	}
	body := make([]byte, contentLength)
	if _, err := io.ReadFull(c.stdout, body); err != nil {
		return rpcMessage{}, err
	}
	var msg rpcMessage
	if err := json.Unmarshal(body, &msg); err != nil {
		return rpcMessage{}, err
	}
	return msg, nil
}

func pathToURI(path string) string {
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	abs = filepath.ToSlash(abs)
	if !strings.HasPrefix(abs, "/") {
		abs = "/" + abs
	}
	return "file://" + abs
}
