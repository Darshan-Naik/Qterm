package hostlink

import (
	"encoding/json"
	"io"
	"sync"
)

// Terminal output can outrun the link to a machine by far. Past outboxSoft it
// is left out, and once the link has caught up the terminals it was left out
// of are named in a PtyBehindEvent, to be read again whole. Everything else is
// always sent; a client so far behind that even that piles up is let go, and
// starts over when it connects again.
const (
	outboxSoft = 1 << 20
	outboxLow  = 128 << 10
	outboxHard = 96 << 20
)

// PtyDataEvent is the app's event with a terminal's output.
const PtyDataEvent = "pty:data"

// PtyBehindEvent says some of a terminal's output was left out: {sessionId}.
const PtyBehindEvent = "pty:behind"

type outbox struct {
	mu     sync.Mutex
	wake   *sync.Cond
	queue  [][]byte
	size   int
	behind map[string]bool
	closed bool
}

func newOutbox() *outbox {
	o := &outbox{behind: map[string]bool{}}
	o.wake = sync.NewCond(&o.mu)
	return o
}

// push queues a frame. False when the client is gone or hopelessly behind.
func (o *outbox) push(raw []byte) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.pushLocked(raw)
}

func (o *outbox) pushLocked(raw []byte) bool {
	if o.closed {
		return false
	}
	if o.size+len(raw) > outboxHard {
		o.closeLocked()
		return false
	}
	o.queue = append(o.queue, raw)
	o.size += len(raw)
	o.wake.Signal()
	return true
}

// pushOutput queues a terminal's output, or leaves it out while behind.
func (o *outbox) pushOutput(sessionID string, raw []byte) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.closed {
		return false
	}
	if o.behind[sessionID] || o.size > outboxSoft {
		o.behind[sessionID] = true
		return true
	}
	return o.pushLocked(raw)
}

func (o *outbox) close() {
	o.mu.Lock()
	o.closeLocked()
	o.mu.Unlock()
}

func (o *outbox) closeLocked() {
	o.closed = true
	o.queue = nil
	o.wake.Broadcast()
}

// drain writes what is queued until closed or the writer fails.
func (o *outbox) drain(w io.Writer) {
	for {
		o.mu.Lock()
		for len(o.queue) == 0 && !o.closed {
			o.wake.Wait()
		}
		if o.closed {
			o.mu.Unlock()
			return
		}
		raw := o.queue[0]
		o.queue[0] = nil
		o.queue = o.queue[1:]
		o.mu.Unlock()

		if _, err := w.Write(raw); err != nil {
			o.close()
			return
		}

		o.mu.Lock()
		o.size -= len(raw)
		if len(o.behind) > 0 && o.size < outboxLow && !o.closed {
			for id := range o.behind {
				data, _ := json.Marshal(map[string]string{"sessionId": id})
				if note, err := encodeFrame(frame{Kind: kindEvent, Event: PtyBehindEvent, Data: data}); err == nil {
					o.pushLocked(note)
				}
			}
			clear(o.behind)
		}
		o.mu.Unlock()
	}
}
