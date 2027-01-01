package hostlink

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"
	"time"
)

// ErrGone is a call to a machine whose connection is lost. What it runs may
// well be running still: this says nothing about it.
var ErrGone = errors.New("the connection to the machine was lost")

// Refusal is a host that won't be driven from here, in its own words.
type Refusal struct{ Why string }

func (r *Refusal) Error() string { return r.Why }

// Client is a connection to a machine's host.
type Client struct {
	Hello Hello

	conn io.ReadWriteCloser
	out  frameWriter

	mu      sync.Mutex
	pending map[uint64]chan frame
	nextID  uint64
	done    chan struct{}
	err     error
}

// Dial starts talking to a host over conn. onEvent is called for each event in
// order, and must be quick.
func Dial(ctx context.Context, conn io.ReadWriteCloser, onEvent func(name string, data json.RawMessage)) (*Client, error) {
	in := newFrameReader(conn)
	type first struct {
		f   frame
		err error
	}
	got := make(chan first, 1)
	go func() {
		if err := in.skipToMagic(); err != nil {
			got <- first{err: err}
			return
		}
		f, err := in.next()
		got <- first{f, err}
	}()
	var hi first
	select {
	case hi = <-got:
	case <-ctx.Done():
		_ = conn.Close()
		return nil, ctx.Err()
	}
	if hi.err != nil {
		_ = conn.Close()
		return nil, hi.err
	}
	if hi.f.Kind != kindHello || hi.f.Hello == nil {
		_ = conn.Close()
		return nil, errors.New("the machine answered, but not as a Qterm host")
	}
	if why := hi.f.Hello.Refused; why != "" {
		_ = conn.Close()
		return nil, &Refusal{why}
	}
	c := &Client{
		Hello: *hi.f.Hello, conn: conn, out: frameWriter{w: conn},
		pending: map[uint64]chan frame{}, done: make(chan struct{}),
	}
	go c.read(in, onEvent)
	return c, nil
}

func (c *Client) read(in *frameReader, onEvent func(string, json.RawMessage)) {
	var err error
	for {
		var f frame
		if f, err = in.next(); err != nil {
			break
		}
		switch f.Kind {
		case kindEvent:
			onEvent(f.Event, f.Data)
		case kindReturn:
			c.mu.Lock()
			ch := c.pending[f.ID]
			delete(c.pending, f.ID)
			c.mu.Unlock()
			if ch != nil {
				ch <- f
			}
		}
	}
	_ = c.conn.Close()
	c.mu.Lock()
	c.err = fmt.Errorf("%w: %v", ErrGone, err)
	pending := c.pending
	c.pending = nil
	c.mu.Unlock()
	for _, ch := range pending {
		close(ch)
	}
	close(c.done)
}

// Call runs a method on the machine. Calls started one after another from one
// goroutine reach it in that order.
func (c *Client) Call(ctx context.Context, method string, args ...json.RawMessage) (json.RawMessage, error) {
	wait, err := c.Start(method, args...)
	if err != nil {
		return nil, err
	}
	return wait(ctx)
}

// Start sends a call and gives back how to wait for its answer.
func (c *Client) Start(method string, args ...json.RawMessage) (func(context.Context) (json.RawMessage, error), error) {
	ch := make(chan frame, 1)
	c.mu.Lock()
	if c.pending == nil {
		c.mu.Unlock()
		return nil, ErrGone
	}
	c.nextID++
	id := c.nextID
	c.pending[id] = ch
	c.mu.Unlock()
	if err := c.out.send(frame{Kind: kindCall, ID: id, Method: method, Args: args}); err != nil {
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
		if errors.Is(err, errFrameSize) {
			return nil, err
		}
		return nil, ErrGone
	}
	return func(ctx context.Context) (json.RawMessage, error) {
		select {
		case f, ok := <-ch:
			if !ok {
				return nil, ErrGone
			}
			if f.Error != "" {
				return nil, errors.New(f.Error)
			}
			return f.Result, nil
		case <-ctx.Done():
			c.mu.Lock()
			delete(c.pending, id)
			c.mu.Unlock()
			return nil, ctx.Err()
		}
	}, nil
}

// Done closes when the connection is lost.
func (c *Client) Done() <-chan struct{} { return c.done }

// Close hangs up. What the machine runs goes on.
func (c *Client) Close() {
	_ = c.conn.Close()
	select {
	case <-c.done:
	case <-time.After(2 * time.Second):
	}
}
