package appext

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"
)

// A script's stdin is written from a goroutine of its own: one stuck in a
// loop stops reading, and once the pipe is full every write to it blocks.
// Nothing in the app waits on that. News for a stuck script is dropped, and
// what it was asked runs into its own timeout.

const (
	outboxMaxEvents = 2000
	outboxMaxBytes  = 64 * 1024 * 1024
	// maxWorkerLine bounds one message from a script; a longer one is skipped.
	maxWorkerLine = 64 * 1024 * 1024
)

var errWorkerGone = errors.New("The extension is not running.")

type outbox struct {
	mu     sync.Mutex
	wake   *sync.Cond
	lines  [][]byte
	bytes  int
	closed bool
}

func newOutbox() *outbox {
	o := &outbox{}
	o.wake = sync.NewCond(&o.mu)
	return o
}

// put queues one message. News (an event) is dropped when the script is far
// behind; anything else is refused only once the queue is full.
func (o *outbox) put(msg map[string]any, news bool) error {
	line, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.closed {
		return errWorkerGone
	}
	if news && len(o.lines) >= outboxMaxEvents {
		return nil
	}
	if o.bytes+len(line) > outboxMaxBytes {
		return fmt.Errorf("The extension is not keeping up.")
	}
	o.lines = append(o.lines, append(line, '\n'))
	o.bytes += len(line) + 1
	o.wake.Signal()
	return nil
}

// close stops taking messages; what is queued is still sent.
func (o *outbox) close() {
	o.mu.Lock()
	o.closed = true
	o.wake.Signal()
	o.mu.Unlock()
}

// drain writes to w until the outbox is closed and empty, or a write fails.
func (o *outbox) drain(w io.WriteCloser) {
	defer w.Close()
	for {
		o.mu.Lock()
		for len(o.lines) == 0 && !o.closed {
			o.wake.Wait()
		}
		lines := o.lines
		o.lines, o.bytes = nil, 0
		done := o.closed && len(lines) == 0
		o.mu.Unlock()
		if done {
			return
		}
		for _, line := range lines {
			if _, err := w.Write(line); err != nil {
				o.mu.Lock()
				o.closed, o.lines, o.bytes = true, nil, 0
				o.mu.Unlock()
				return
			}
		}
	}
}

// readLines calls each for every line of r. One over max is skipped, and
// said so through tooLong, rather than ending the stream.
func readLines(r io.Reader, max int, each func([]byte), tooLong func()) {
	br := bufio.NewReaderSize(r, 64*1024)
	var line []byte
	skipping := false
	for {
		part, err := br.ReadSlice('\n')
		if !skipping {
			if len(line)+len(part) > max {
				skipping, line = true, nil
				tooLong()
			} else {
				line = append(line, part...)
			}
		}
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		if !skipping && len(line) > 0 {
			each(line)
		}
		line, skipping = line[:0], false
		if err != nil {
			return
		}
	}
}
