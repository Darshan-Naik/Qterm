package ptyemit

import (
	"sync"
	"time"
)

const (
	flushInterval = 12 * time.Millisecond
	flushBytes    = 64 << 10 // flush early on large dumps
)

// Handler receives coalesced PTY output for a session.
type Handler func(sessionID string, data []byte)

// Coalescer batches rapid PTY reads into ~12ms frames so scrollback append,
// base64 encode, and EventsEmit run once per frame instead of per OS read.
type Coalescer struct {
	mu      sync.Mutex
	streams map[string]*stream
	onFlush Handler
}

type stream struct {
	// deliver is held from taking a frame to handing it on, so a timer's frame
	// and an immediate one can't pass each other.
	deliver sync.Mutex
	buf     []byte
	timer   *time.Timer
}

func New(onFlush Handler) *Coalescer {
	return &Coalescer{streams: make(map[string]*stream), onFlush: onFlush}
}

func (c *Coalescer) Push(sessionID string, data []byte) {
	c.push(sessionID, data, false)
}

// PushImmediate appends and flushes the session buffer now (terminal queries
// that still need an emulator reply, e.g. CPR, must not sit in the 12ms window).
func (c *Coalescer) PushImmediate(sessionID string, data []byte) {
	c.push(sessionID, data, true)
}

func (c *Coalescer) push(sessionID string, data []byte, immediate bool) {
	if len(data) == 0 || c.onFlush == nil {
		return
	}
	c.mu.Lock()
	s := c.streams[sessionID]
	if s == nil {
		s = &stream{}
		c.streams[sessionID] = s
	}
	s.buf = append(s.buf, data...)
	flushNow := immediate || len(s.buf) >= flushBytes
	if !flushNow && s.timer == nil {
		s.timer = time.AfterFunc(flushInterval, func() { c.flush(sessionID, s) })
	}
	c.mu.Unlock()
	if flushNow {
		c.flush(sessionID, s)
	}
}

func (c *Coalescer) flush(sessionID string, s *stream) {
	s.deliver.Lock()
	defer s.deliver.Unlock()
	c.mu.Lock()
	if s.timer != nil {
		s.timer.Stop()
		s.timer = nil
	}
	frame := s.buf
	s.buf = nil
	c.mu.Unlock()
	if len(frame) > 0 {
		c.onFlush(sessionID, frame)
	}
}

// Remove hands on what a finished session still has waiting and forgets it.
func (c *Coalescer) Remove(sessionID string) {
	c.mu.Lock()
	s := c.streams[sessionID]
	delete(c.streams, sessionID)
	c.mu.Unlock()
	if s != nil {
		c.flush(sessionID, s)
	}
}

// FlushAll drains every pending session (call on shutdown).
func (c *Coalescer) FlushAll() {
	c.mu.Lock()
	pending := make(map[string]*stream, len(c.streams))
	for id, s := range c.streams {
		pending[id] = s
	}
	c.mu.Unlock()
	for id, s := range pending {
		c.flush(id, s)
	}
}
