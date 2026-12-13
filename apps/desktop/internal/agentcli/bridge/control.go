package bridge

import (
	"bufio"
	"encoding/json"
	"net"
	"strconv"
	"sync"
	"time"

	"qterm/internal/control"
)

// controlDialTimeout bounds connecting to the app's control socket. It is a
// local unix socket: when the app is up the dial is instant, and when it is
// not the file is missing or refuses at once.
const controlDialTimeout = 2 * time.Second

// controlReply is one line back from the control socket.
type controlReply struct {
	ID     string          `json:"id"`
	OK     bool            `json:"ok"`
	Result json.RawMessage `json:"result,omitempty"`
	Error  string          `json:"error,omitempty"`
}

// controlClient forwards calls to the app's control socket. One connection is
// shared by every call; replies are matched by id, so a slow tool never holds
// up a fast one. A dropped connection is redialled on the next call.
type controlClient struct {
	path   string
	caller string

	mu      sync.Mutex
	conn    net.Conn
	pending map[string]chan controlReply
	nextID  uint64
}

func newControlClient(path, caller string) *controlClient {
	return &controlClient{path: path, caller: caller, pending: map[string]chan controlReply{}}
}

// call runs one request. It never returns a Go error: a transport failure
// comes back as ok:false with a message the agent can read.
func (c *controlClient) call(tool string, args map[string]any) controlReply {
	if c == nil || c.path == "" || c.caller == "" {
		return controlReply{Error: "This session is not running inside Qterm."}
	}
	if args == nil {
		args = map[string]any{}
	}
	c.mu.Lock()
	conn, err := c.connLocked()
	if err != nil {
		c.mu.Unlock()
		return controlReply{Error: "Qterm is not running."}
	}
	c.nextID++
	id := strconv.FormatUint(c.nextID, 10)
	ch := make(chan controlReply, 1)
	c.pending[id] = ch
	c.mu.Unlock()

	raw, _ := json.Marshal(control.Request{ID: id, Tool: tool, Args: args, CallerSessionID: c.caller})
	raw = append(raw, '\n')
	c.mu.Lock()
	_, err = conn.Write(raw)
	c.mu.Unlock()
	if err != nil {
		c.drop(conn, "The connection to Qterm dropped.")
	}
	return <-ch
}

// connLocked returns the live connection, dialling when there is none.
func (c *controlClient) connLocked() (net.Conn, error) {
	if c.conn != nil {
		return c.conn, nil
	}
	conn, err := net.DialTimeout("unix", c.path, controlDialTimeout)
	if err != nil {
		return nil, err
	}
	c.conn = conn
	go c.readLoop(conn)
	return conn, nil
}

func (c *controlClient) readLoop(conn net.Conn) {
	r := bufio.NewReaderSize(conn, 64*1024)
	for {
		line, err := r.ReadBytes('\n')
		if len(line) > 0 {
			var reply controlReply
			if json.Unmarshal(line, &reply) == nil && reply.ID != "" {
				c.mu.Lock()
				ch := c.pending[reply.ID]
				delete(c.pending, reply.ID)
				c.mu.Unlock()
				if ch != nil {
					ch <- reply
				}
			}
		}
		if err != nil {
			c.drop(conn, "The connection to Qterm closed.")
			return
		}
	}
}

// drop forgets conn and fails every call still waiting on it.
func (c *controlClient) drop(conn net.Conn, reason string) {
	c.mu.Lock()
	if c.conn != conn {
		c.mu.Unlock()
		return
	}
	c.conn = nil
	waiting := c.pending
	c.pending = map[string]chan controlReply{}
	c.mu.Unlock()
	_ = conn.Close()
	for _, ch := range waiting {
		ch <- controlReply{Error: reason}
	}
}

// close shuts the connection, if any.
func (c *controlClient) close() {
	if c == nil {
		return
	}
	c.mu.Lock()
	conn := c.conn
	c.mu.Unlock()
	if conn != nil {
		c.drop(conn, "Closed.")
	}
}

// listTools asks the app for the caller's tools. nil when the app can't answer.
func (c *controlClient) listTools() []map[string]any {
	reply := c.call("__list__", nil)
	if !reply.OK {
		return nil
	}
	var tools []map[string]any
	if json.Unmarshal(reply.Result, &tools) != nil {
		return nil
	}
	return tools
}

// allowed filters names down to what the caller may use. ok is false when
// the app can't answer, so the caller can fall back.
func (c *controlClient) allowed(names []string) (map[string]bool, bool) {
	list := make([]any, 0, len(names))
	for _, n := range names {
		list = append(list, n)
	}
	reply := c.call("__allowed__", map[string]any{"tools": list})
	if !reply.OK {
		return nil, false
	}
	var out []string
	if json.Unmarshal(reply.Result, &out) != nil {
		return nil, false
	}
	set := make(map[string]bool, len(out))
	for _, n := range out {
		set[n] = true
	}
	return set, true
}
