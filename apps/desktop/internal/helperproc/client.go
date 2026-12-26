// Package helperproc talks to a long-lived native helper over newline JSON.
package helperproc

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync"
	"time"
)

// Error is a helper-side failure meant for the caller (agent or UI).
type Error struct {
	Code    string
	Message string
}

func (e *Error) Error() string {
	if e.Message != "" {
		return e.Message
	}
	return e.Code
}

// Event is an unsolicited line from the helper (dictation partials, levels).
type Event map[string]any

// Client owns one child process and multiplexes request/response by id.
type Client struct {
	Name    string
	Path    string
	Timeout time.Duration
	OnEvent func(Event)
	// OnExit hears that the helper ended by itself (not through Stop).
	OnExit func()

	mu      sync.Mutex
	writeMu sync.Mutex
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	nextID  int
	pending map[int]chan reply
}

type reply struct {
	ok     bool
	result map[string]any
	err    *Error
}

// Call sends {id,method,params} and waits for the matching response.
func (c *Client) Call(method string, params map[string]any) (map[string]any, error) {
	if params == nil {
		params = map[string]any{}
	}
	timeout := c.Timeout
	if timeout <= 0 {
		timeout = 75 * time.Second
	}

	c.mu.Lock()
	if err := c.ensureLocked(); err != nil {
		c.mu.Unlock()
		return nil, err
	}
	id := c.nextID
	c.nextID++
	ch := make(chan reply, 1)
	if c.pending == nil {
		c.pending = map[int]chan reply{}
	}
	c.pending[id] = ch
	stdin := c.stdin
	line, err := json.Marshal(map[string]any{"id": id, "method": method, "params": params})
	if err != nil {
		delete(c.pending, id)
		c.mu.Unlock()
		return nil, err
	}
	c.mu.Unlock()

	line = append(line, '\n')
	c.writeMu.Lock()
	_, writeErr := stdin.Write(line)
	c.writeMu.Unlock()
	if writeErr != nil {
		c.Stop()
		return nil, &Error{Code: "helper_exited", Message: c.name() + " stopped. Try again."}
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case r := <-ch:
		if !r.ok {
			if r.err == nil {
				return nil, &Error{Code: "internal", Message: "The action failed."}
			}
			return nil, r.err
		}
		if r.result == nil {
			return map[string]any{}, nil
		}
		return r.result, nil
	case <-timer.C:
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
		c.Stop()
		return nil, &Error{Code: "timeout", Message: "That took too long and was abandoned."}
	}
}

// Stop kills the helper and fails in-flight calls.
func (c *Client) Stop() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.failAllLocked(&Error{Code: "helper_exited", Message: c.name() + " was stopped."})
	if c.stdin != nil {
		_ = c.stdin.Close()
		c.stdin = nil
	}
	if c.cmd != nil && c.cmd.Process != nil {
		// readLoop reaps it.
		_ = c.cmd.Process.Kill()
	}
	c.cmd = nil
}

func (c *Client) name() string {
	if c.Name != "" {
		return c.Name
	}
	return "Helper"
}

func (c *Client) ensureLocked() error {
	if c.cmd != nil {
		return nil
	}
	if c.Path == "" {
		return &Error{Code: "unavailable", Message: c.name() + " is not available in this build."}
	}
	if _, err := os.Stat(c.Path); err != nil {
		return &Error{Code: "unavailable", Message: c.name() + " is not available in this build."}
	}
	cmd := exec.Command(c.Path)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return err
	}
	cmd.Stderr = io.Discard
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		return &Error{Code: "unavailable", Message: fmt.Sprintf("Could not start %s.", c.name())}
	}
	c.cmd = cmd
	c.stdin = stdin
	if c.pending == nil {
		c.pending = map[int]chan reply{}
	}
	go c.readLoop(stdout, cmd)
	return nil
}

func (c *Client) readLoop(stdout io.Reader, cmd *exec.Cmd) {
	sc := bufio.NewScanner(stdout)
	// Screenshots and trees can be large JSON lines.
	buf := make([]byte, 0, 64*1024)
	sc.Buffer(buf, 8*1024*1024)
	for sc.Scan() {
		c.onLine(sc.Text())
	}
	// A line too long to read ends the scan with the helper still running.
	_ = cmd.Process.Kill()
	_ = cmd.Wait()

	c.mu.Lock()
	if c.cmd != cmd {
		c.mu.Unlock()
		return
	}
	c.cmd = nil
	c.stdin = nil
	c.failAllLocked(&Error{Code: "helper_exited", Message: c.name() + " stopped. Try again."})
	onExit := c.OnExit
	c.mu.Unlock()
	if onExit != nil {
		onExit()
	}
}

func (c *Client) onLine(line string) {
	var msg struct {
		ID     any            `json:"id"`
		OK     *bool          `json:"ok"`
		Result map[string]any `json:"result"`
		Error  *struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Event string `json:"event"`
	}
	if err := json.Unmarshal([]byte(line), &msg); err != nil {
		return
	}
	if msg.Event != "" {
		var raw map[string]any
		_ = json.Unmarshal([]byte(line), &raw)
		c.mu.Lock()
		cb := c.OnEvent
		c.mu.Unlock()
		if cb != nil {
			cb(raw)
		}
		return
	}
	if msg.OK == nil {
		return
	}
	id, ok := asInt(msg.ID)
	if !ok {
		return
	}
	c.mu.Lock()
	ch := c.pending[id]
	delete(c.pending, id)
	c.mu.Unlock()
	if ch == nil {
		return
	}
	if *msg.OK {
		ch <- reply{ok: true, result: msg.Result}
		return
	}
	err := &Error{Code: "internal", Message: "The action failed."}
	if msg.Error != nil {
		if msg.Error.Code != "" {
			err.Code = msg.Error.Code
		}
		if msg.Error.Message != "" {
			err.Message = msg.Error.Message
		}
	}
	ch <- reply{ok: false, err: err}
}

func (c *Client) failAllLocked(err *Error) {
	for id, ch := range c.pending {
		ch <- reply{ok: false, err: err}
		delete(c.pending, id)
	}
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
