package lsp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"qterm/internal/shellenv"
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

	nextID atomic.Int64
	ready  atomic.Bool
	// mu guards pending only. Writing has its own lock: a write can block
	// until the server reads, which it may not do until its replies are read.
	mu      sync.Mutex
	pending map[int64]chan rpcResult // nil once the server has gone
	writeMu sync.Mutex

	onDiagnostics func(uri string, diags []interface{})
	onExit        func(*Connection)

	// Pull diagnostics, for a server that advertises diagnosticProvider
	// (TypeScript 7's reports only when asked): documents open with it, each
	// one's last resultId, and a generation per document so a reply that a
	// newer pull or a close has overtaken is dropped.
	pulls      atomic.Bool
	pullMu     sync.Mutex
	open       map[string]bool
	resultIDs  map[string]string
	generation map[string]int
	pullTimer  *time.Timer
}

// After a change, other open files can gain or lose errors too (a renamed
// export), so every open file is asked again once edits pause.
const pullDelay = 150 * time.Millisecond

// spawnEnv is the environment a server runs with; tests swap it.
var spawnEnv = shellenv.Env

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

func startConnection(projectPath string, launch LaunchSpec, onDiag func(string, []interface{}), onExit func(*Connection)) (*Connection, error) {
	ctx, cancel := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, launch.Command, launch.Args...)
	cmd.Dir = projectPath
	env := append(spawnEnv(projectPath), launch.Env...)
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
		open:          map[string]bool{},
		resultIDs:     map[string]string{},
		generation:    map[string]int{},
	}
	go c.readLoop()
	go func() {
		_ = cmd.Wait()
		c.ready.Store(false)
		c.failPending()
		if c.onExit != nil {
			c.onExit(c)
		}
	}()

	rootURI := pathToURI(projectPath)
	initRaw, err := c.Request("initialize", map[string]interface{}{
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
				// Servers tag unused (1) / deprecated (2) code only for
				// clients that declare it; the editor fades / strikes it.
				"publishDiagnostics": map[string]interface{}{
					"relatedInformation": true,
					"tagSupport":         map[string]interface{}{"valueSet": []int{1, 2}},
				},
				"diagnostic": map[string]interface{}{
					"dynamicRegistration":    false,
					"relatedDocumentSupport": false,
				},
			},
			"workspace": map[string]interface{}{
				"workspaceFolders": true,
				"configuration":    true,
				"diagnostics":      map[string]interface{}{"refreshSupport": true},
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
	var init struct {
		Capabilities struct {
			DiagnosticProvider json.RawMessage `json:"diagnosticProvider"`
		} `json:"capabilities"`
	}
	if json.Unmarshal(initRaw, &init) == nil {
		dp := bytes.TrimSpace(init.Capabilities.DiagnosticProvider)
		c.pulls.Store(len(dp) > 0 && string(dp) != "null" && string(dp) != "false")
	}
	_ = c.Notify("initialized", map[string]interface{}{})
	c.ready.Store(true)
	return c, nil
}

func (c *Connection) IsReady() bool { return c.ready.Load() }

var errExited = errors.New("Language server exited")

// failPending answers everyone still waiting on a server that has gone.
func (c *Connection) failPending() {
	c.mu.Lock()
	waiting := c.pending
	c.pending = nil
	c.mu.Unlock()
	for _, ch := range waiting {
		ch <- rpcResult{err: errExited}
	}
}

func (c *Connection) Request(method string, params interface{}) (json.RawMessage, error) {
	id := c.nextID.Add(1)
	ch := make(chan rpcResult, 1)
	c.mu.Lock()
	if c.pending == nil {
		c.mu.Unlock()
		return nil, errExited
	}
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
	err := c.write(map[string]interface{}{
		"jsonrpc": "2.0",
		"method":  method,
		"params":  params,
	})
	if c.pulls.Load() {
		c.trackForPull(method, documentURI(params))
	}
	return err
}

// documentURI reads params.textDocument.uri from a notification's params.
func documentURI(params interface{}) string {
	m, ok := params.(map[string]interface{})
	if !ok {
		return ""
	}
	td, ok := m["textDocument"].(map[string]interface{})
	if !ok {
		return ""
	}
	uri, _ := td["uri"].(string)
	return uri
}

func (c *Connection) trackForPull(method, uri string) {
	if uri == "" {
		return
	}
	switch method {
	case "textDocument/didClose":
		c.pullMu.Lock()
		delete(c.open, uri)
		delete(c.resultIDs, uri)
		delete(c.generation, uri)
		c.pullMu.Unlock()
	case "textDocument/didOpen":
		c.pullMu.Lock()
		c.open[uri] = true
		c.pullMu.Unlock()
		// Asked at once: a file just opened has no errors shown yet, and a
		// problems check may be waiting on this report.
		go c.pull(uri)
	case "textDocument/didChange", "textDocument/didSave":
		c.schedulePulls()
	}
}

func (c *Connection) schedulePulls() {
	c.pullMu.Lock()
	defer c.pullMu.Unlock()
	if c.pullTimer != nil {
		return
	}
	c.pullTimer = time.AfterFunc(pullDelay, func() {
		c.pullMu.Lock()
		c.pullTimer = nil
		uris := make([]string, 0, len(c.open))
		for uri := range c.open {
			uris = append(uris, uri)
		}
		c.pullMu.Unlock()
		for _, uri := range uris {
			go c.pull(uri)
		}
	})
}

func (c *Connection) pull(uri string) {
	c.pullMu.Lock()
	gen := c.generation[uri] + 1
	c.generation[uri] = gen
	params := map[string]interface{}{"textDocument": map[string]string{"uri": uri}}
	if id := c.resultIDs[uri]; id != "" {
		params["previousResultId"] = id
	}
	c.pullMu.Unlock()
	raw, err := c.Request("textDocument/diagnostic", params)
	if err != nil {
		// The document changed again or the server is going away: the next
		// pull or the restart covers it.
		return
	}
	var report struct {
		Kind     string        `json:"kind"`
		ResultID string        `json:"resultId"`
		Items    []interface{} `json:"items"`
	}
	if json.Unmarshal(raw, &report) != nil {
		return
	}
	c.pullMu.Lock()
	current := c.generation[uri] == gen && c.open[uri]
	if current && report.ResultID != "" {
		c.resultIDs[uri] = report.ResultID
	}
	c.pullMu.Unlock()
	if !current || report.Kind != "full" || c.onDiagnostics == nil {
		return
	}
	c.onDiagnostics(uri, report.Items)
}

func (c *Connection) pullingFor(uri string) bool {
	if !c.pulls.Load() {
		return false
	}
	c.pullMu.Lock()
	defer c.pullMu.Unlock()
	return c.open[uri]
}

func (c *Connection) Dispose() error {
	c.ready.Store(false)
	c.pullMu.Lock()
	if c.pullTimer != nil {
		c.pullTimer.Stop()
		c.pullTimer = nil
	}
	c.pullMu.Unlock()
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
	msg := append([]byte(fmt.Sprintf("Content-Length: %d\r\n\r\n", len(body))), body...)
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	_, err = c.stdin.Write(msg)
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
		if json.Unmarshal(msg.Params, &p) != nil || c.onDiagnostics == nil {
			return
		}
		// A server pulled from reports through the pull; a push alongside it
		// (an empty one, say) would wipe what the pull found.
		if c.pullingFor(p.URI) {
			return
		}
		c.onDiagnostics(p.URI, p.Diagnostics)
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
	case "workspace/diagnostic/refresh":
		c.schedulePulls()
		result = nil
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
	const maxLSPMessageBytes = 64 << 20
	if contentLength <= 0 || contentLength > maxLSPMessageBytes {
		return rpcMessage{}, fmt.Errorf("invalid Content-Length: %d", contentLength)
	}
	body := make([]byte, contentLength)
	if _, err := io.ReadFull(c.stdout, body); err != nil {
		return rpcMessage{}, err
	}
	var msg rpcMessage
	// One malformed message is skipped (it matches nothing); the framing still
	// says where the next begins.
	if json.Unmarshal(body, &msg) != nil {
		return rpcMessage{}, nil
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
	return (&url.URL{Scheme: "file", Path: abs}).String()
}

// uriToPath is a file URI's path, percent-decoded, so URIs encoded by
// different clients compare equal.
func uriToPath(uri string) string {
	if u, err := url.Parse(uri); err == nil && u.Scheme == "file" {
		return u.Path
	}
	return strings.TrimPrefix(uri, "file://")
}
