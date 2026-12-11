package acp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
)

// JSON-RPC 2.0 over a CLI's stdio (one JSON object per line). Used by agents
// that speak the Agent Client Protocol headless.

type jsonValue = map[string]any

type rpcError struct {
	msg  string
	code int
}

func (e *rpcError) Error() string { return e.msg }
func (e *rpcError) Code() int     { return e.code }

type rpcHandlers struct {
	onNotification func(method string, params jsonValue)
	onRequest      func(id any, method string, params jsonValue)
	onExit         func(stderr string)
}

type jsonRPC struct {
	mu      sync.Mutex
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	pending map[int]chan rpcResult
	nextID  atomic.Int64
	closed  atomic.Bool
	stderr  strings.Builder
}

type rpcResult struct {
	value jsonValue
	err   error
}

func openJSONRPC(bin string, args []string, cwd string, env map[string]string, h rpcHandlers) *jsonRPC {
	cmd := exec.Command(bin, args...)
	if cwd != "" {
		cmd.Dir = cwd
	}
	cmd.Env = mergeEnv(os.Environ(), env)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		go h.onExit(err.Error())
		r := &jsonRPC{pending: map[int]chan rpcResult{}}
		r.closed.Store(true)
		return r
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		go h.onExit(err.Error())
		r := &jsonRPC{pending: map[int]chan rpcResult{}}
		r.closed.Store(true)
		return r
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		_ = stdin.Close()
		go h.onExit(err.Error())
		r := &jsonRPC{pending: map[int]chan rpcResult{}}
		r.closed.Store(true)
		return r
	}
	r := &jsonRPC{
		cmd:     cmd,
		stdin:   stdin,
		pending: map[int]chan rpcResult{},
	}
	if err := cmd.Start(); err != nil {
		r.closed.Store(true)
		go h.onExit(err.Error())
		return r
	}
	go r.readStdout(stdout, h)
	go r.readStderr(stderr)
	go func() {
		_ = cmd.Wait()
		r.finish(h)
	}()
	return r
}

func (r *jsonRPC) readStdout(stdout io.Reader, h rpcHandlers) {
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 0, 64*1024), 8*1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var msg jsonValue
		if json.Unmarshal([]byte(line), &msg) != nil {
			continue
		}
		method, _ := msg["method"].(string)
		if method != "" {
			params := asRecord(msg["params"])
			if msg["id"] != nil {
				if h.onRequest != nil {
					h.onRequest(msg["id"], method, params)
				}
			} else if h.onNotification != nil {
				h.onNotification(method, params)
			}
			continue
		}
		id, ok := asInt(msg["id"])
		if !ok {
			continue
		}
		r.mu.Lock()
		ch := r.pending[id]
		delete(r.pending, id)
		r.mu.Unlock()
		if ch == nil {
			continue
		}
		if errObj, has := msg["error"]; has {
			er := asRecord(errObj)
			code, _ := asInt(er["code"])
			ch <- rpcResult{err: &rpcError{msg: asString(er["message"]), code: code}}
			continue
		}
		ch <- rpcResult{value: asRecord(msg["result"])}
	}
}

func (r *jsonRPC) readStderr(stderr io.Reader) {
	buf := make([]byte, 2048)
	for {
		n, err := stderr.Read(buf)
		if n > 0 {
			r.mu.Lock()
			r.stderr.Write(buf[:n])
			if r.stderr.Len() > 2000 {
				s := r.stderr.String()
				r.stderr.Reset()
				r.stderr.WriteString(s[len(s)-2000:])
			}
			r.mu.Unlock()
		}
		if err != nil {
			return
		}
	}
}

func (r *jsonRPC) finish(h rpcHandlers) {
	if !r.closed.CompareAndSwap(false, true) {
		return
	}
	r.mu.Lock()
	for id, ch := range r.pending {
		ch <- rpcResult{err: fmt.Errorf("The agent stopped.")}
		delete(r.pending, id)
	}
	stderr := r.stderr.String()
	r.mu.Unlock()
	if h.onExit != nil {
		h.onExit(stderr)
	}
}

func (r *jsonRPC) request(method string, params any) (jsonValue, error) {
	if r.closed.Load() {
		return nil, fmt.Errorf("The agent stopped.")
	}
	id := int(r.nextID.Add(1))
	ch := make(chan rpcResult, 1)
	r.mu.Lock()
	r.pending[id] = ch
	r.mu.Unlock()
	if err := r.write(map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params}); err != nil {
		r.mu.Lock()
		delete(r.pending, id)
		r.mu.Unlock()
		return nil, err
	}
	res := <-ch
	return res.value, res.err
}

func (r *jsonRPC) notify(method string, params any) {
	msg := map[string]any{"jsonrpc": "2.0", "method": method}
	if params != nil {
		msg["params"] = params
	}
	_ = r.write(msg)
}

func (r *jsonRPC) respond(id any, result any) {
	_ = r.write(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
}

func (r *jsonRPC) reject(id any, message string) {
	_ = r.write(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"error":   map[string]any{"code": -32601, "message": message},
	})
}

func (r *jsonRPC) write(msg any) error {
	if r.closed.Load() {
		return fmt.Errorf("The agent stopped.")
	}
	b, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	_, err = r.stdin.Write(append(b, '\n'))
	return err
}

func (r *jsonRPC) close() {
	if !r.closed.CompareAndSwap(false, true) {
		return
	}
	r.mu.Lock()
	for id, ch := range r.pending {
		ch <- rpcResult{err: fmt.Errorf("The agent stopped.")}
		delete(r.pending, id)
	}
	r.mu.Unlock()
	_ = r.stdin.Close()
	if r.cmd != nil && r.cmd.Process != nil {
		_ = r.cmd.Process.Signal(os.Interrupt)
	}
}

func mergeEnv(base []string, extra map[string]string) []string {
	if len(extra) == 0 {
		out := append([]string{}, base...)
		out = append(out, "CLICOLOR=0", "GIT_TERMINAL_PROMPT=0")
		return out
	}
	idx := map[string]int{}
	out := make([]string, 0, len(base)+len(extra)+2)
	for _, e := range base {
		if i := strings.IndexByte(e, '='); i > 0 {
			idx[e[:i]] = len(out)
		}
		out = append(out, e)
	}
	set := func(k, v string) {
		if i, ok := idx[k]; ok {
			out[i] = k + "=" + v
			return
		}
		idx[k] = len(out)
		out = append(out, k+"="+v)
	}
	set("CLICOLOR", "0")
	set("GIT_TERMINAL_PROMPT", "0")
	for k, v := range extra {
		set(k, v)
	}
	return out
}

func asRecord(v any) jsonValue {
	if m, ok := v.(map[string]any); ok && m != nil {
		return m
	}
	return jsonValue{}
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

func asArray(v any) []any {
	a, _ := v.([]any)
	return a
}

func asInt(v any) (int, bool) {
	switch n := v.(type) {
	case float64:
		return int(n), true
	case int:
		return n, true
	case int64:
		return int(n), true
	case json.Number:
		i, err := n.Int64()
		return int(i), err == nil
	default:
		return 0, false
	}
}
