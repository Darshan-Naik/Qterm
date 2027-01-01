package hostlink

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"

	"github.com/google/uuid"
)

// SocketName is the host's socket in its data folder.
const SocketName = "host.sock"

// Host serves this computer's sessions to the apps that connect to it.
type Host struct {
	hello Hello
	call  func(method string, args []json.RawMessage) (any, error)

	// Admit looks at who is at the socket before anything is said, and gives why
	// they can't come in. Nil lets in whoever can open it.
	Admit func(net.Conn) error

	watching atomic.Int32 // how many clients there are
	mu       sync.Mutex
	ln       net.Listener
	clients  map[*hostClient]struct{}
	closed   bool
}

type hostClient struct {
	conn io.ReadWriteCloser
	out  *outbox
}

// NewHost makes a host that answers calls with call.
func NewHost(hello Hello, call func(string, []json.RawMessage) (any, error)) *Host {
	hello.Protocol, hello.Run = Protocol, uuid.NewString()
	return &Host{hello: hello, call: call, clients: map[*hostClient]struct{}{}}
}

// Run is what the host tells itself apart by.
func (h *Host) Run() string {
	if h == nil {
		return ""
	}
	return h.hello.Run
}

// Listen opens the socket under dataDir. The caller holds the host's lock, so
// one already there was left by a host that is gone.
func (h *Host) Listen(dataDir string) error {
	path := filepath.Join(dataDir, SocketName)
	// The folder is the lock on the door: the socket is made before its own
	// mode can be set.
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	if err := os.Chmod(dataDir, 0o700); err != nil {
		return err
	}
	_ = os.Remove(path)
	ln, err := net.Listen("unix", path)
	if err != nil {
		return err
	}
	if err := os.Chmod(path, 0o600); err != nil {
		_ = ln.Close()
		return err
	}
	h.mu.Lock()
	h.ln = ln
	h.mu.Unlock()
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go h.receive(conn)
		}
	}()
	return nil
}

func (h *Host) receive(conn net.Conn) {
	if h.Admit != nil {
		if err := h.Admit(conn); err != nil {
			if raw, e := encodeFrame(frame{Kind: kindHello, Hello: &Hello{Protocol: Protocol, Refused: err.Error()}}); e == nil {
				_, _ = conn.Write(append([]byte(Magic), raw...))
			}
			_ = conn.Close()
			return
		}
	}
	h.Serve(conn)
}

// Watched reports whether anybody is connected.
func (h *Host) Watched() bool { return h != nil && h.watching.Load() > 0 }

// inOrder are calls that mean something only in the order they were made: what
// is typed, the size it is typed at, and the edits a language server is told of.
// They are quick, so they are run as
// they are read.
var inOrder = map[string]bool{"WriteSession": true, "WriteSessionBytes": true, "ResizeSession": true, "LspNotify": true}

// Serve talks to one app until it goes.
func (h *Host) Serve(conn io.ReadWriteCloser) {
	c := &hostClient{conn: conn, out: newOutbox()}
	defer conn.Close()
	hello, err := encodeFrame(frame{Kind: kindHello, Hello: &h.hello})
	if err != nil {
		return
	}
	c.out.push(append([]byte(Magic), hello...))

	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return
	}
	h.clients[c] = struct{}{}
	h.mu.Unlock()
	h.watching.Add(1)
	defer func() {
		h.watching.Add(-1)
		h.mu.Lock()
		delete(h.clients, c)
		h.mu.Unlock()
		c.out.close()
	}()

	go func() {
		c.out.drain(conn)
		_ = conn.Close()
	}()

	in := newFrameReader(conn)
	for {
		f, err := in.next()
		if err != nil {
			return
		}
		if f.Kind != kindCall {
			continue
		}
		if inOrder[f.Method] {
			h.answer(c, f)
		} else {
			go h.answer(c, f)
		}
	}
}

func (h *Host) answer(c *hostClient, f frame) {
	back := frame{Kind: kindReturn, ID: f.ID}
	result, err := h.call(f.Method, f.Args)
	if err == nil && result != nil {
		back.Result, err = json.Marshal(result)
	}
	if err != nil {
		back.Result, back.Error = nil, err.Error()
		if back.Error == "" {
			back.Error = "failed"
		}
	}
	raw, err := encodeFrame(back)
	if errors.Is(err, errFrameSize) {
		raw, err = encodeFrame(frame{Kind: kindReturn, ID: f.ID, Error: "That is too large to bring over."})
	}
	if err == nil {
		c.out.push(raw)
	}
}

// Publish sends an event to every app connected.
func (h *Host) Publish(name string, data any) {
	if !h.Watched() {
		return
	}
	body, err := json.Marshal(data)
	if err != nil {
		return
	}
	raw, err := encodeFrame(frame{Kind: kindEvent, Event: name, Data: body})
	if err != nil {
		return
	}
	output := ""
	if name == PtyDataEvent {
		if m, ok := data.(map[string]any); ok {
			output, _ = m["sessionId"].(string)
		}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if output != "" {
			c.out.pushOutput(output, raw)
		} else {
			c.out.push(raw)
		}
	}
}

// LetGo ends every connection there is. New ones are still answered.
func (h *Host) LetGo() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		c.out.close()
		_ = c.conn.Close()
	}
}

// Close lets every app go and stops listening.
func (h *Host) Close() {
	h.mu.Lock()
	h.closed = true
	ln := h.ln
	h.ln = nil
	clients := h.clients
	h.clients = map[*hostClient]struct{}{}
	h.mu.Unlock()
	if ln != nil {
		_ = ln.Close()
	}
	for c := range clients {
		c.out.close()
		_ = c.conn.Close()
	}
}
