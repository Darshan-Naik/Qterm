// Package hostlink is how an app drives a Qterm that runs somewhere else: the
// far one is a Host, this end a Client, and between them goes any stream of
// bytes. It knows nothing of what carries the stream or of the app's calls, so
// every way in (ssh today) shares it. Nothing here listens on a network: a
// host's only door is a socket file its owner alone can open.
package hostlink

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"
)

// Protocol is what the two ends must agree on. Raise it when an old host could
// no longer follow a new app.
const Protocol = 1

// maxFrame bounds one message: a chat with pictures in it, and room to spare.
const maxFrame = 64 << 20

// Magic starts the stream. A login script on the machine may print ahead of
// it, and all of that is skipped.
const Magic = "\x00qterm-host/1\n"

// maxPreamble is how much a login script may print before the host speaks.
const maxPreamble = 256 << 10

// Frame kinds.
const (
	kindHello  = "hello"
	kindCall   = "call"
	kindReturn = "return"
	kindEvent  = "event"
)

// Hello is the first thing a host says.
type Hello struct {
	Protocol int    `json:"protocol"`
	Version  string `json:"version"`
	// Build tells one build of a version from another.
	Build string `json:"build"`
	OS    string `json:"os"`
	Arch  string `json:"arch"`
	Name  string `json:"name"`
	Home  string `json:"home"`
	// Run is this host's own, made anew each time it starts: two connections
	// that say the same have the same one at the other end.
	Run string `json:"run,omitempty"`
	// App is set when it is the app itself, with its own windows, and not a host
	// put there for this.
	App bool `json:"app,omitempty"`
	// Refused is why it won't be driven from there. Nothing follows.
	Refused string `json:"refused,omitempty"`
}

type frame struct {
	Kind   string            `json:"k"`
	ID     uint64            `json:"id,omitempty"`
	Method string            `json:"m,omitempty"`
	Args   []json.RawMessage `json:"a,omitempty"`
	Result json.RawMessage   `json:"r,omitempty"`
	Error  string            `json:"e,omitempty"`
	Event  string            `json:"ev,omitempty"`
	Data   json.RawMessage   `json:"d,omitempty"`
	Hello  *Hello            `json:"h,omitempty"`
}

var errFrameSize = errors.New("message is too large")

func encodeFrame(f frame) ([]byte, error) {
	body, err := json.Marshal(f)
	if err != nil {
		return nil, err
	}
	if len(body) > maxFrame {
		return nil, errFrameSize
	}
	out := make([]byte, 4, 4+len(body))
	binary.BigEndian.PutUint32(out, uint32(len(body)))
	return append(out, body...), nil
}

type frameReader struct{ r *bufio.Reader }

func newFrameReader(r io.Reader) *frameReader {
	return &frameReader{r: bufio.NewReaderSize(r, 64<<10)}
}

// skipToMagic reads past whatever a login script printed.
func (f *frameReader) skipToMagic() error {
	matched := 0
	for range maxPreamble {
		b, err := f.r.ReadByte()
		if err != nil {
			return err
		}
		switch {
		case b == Magic[matched]:
			matched++
			if matched == len(Magic) {
				return nil
			}
		case b == Magic[0]:
			matched = 1
		default:
			matched = 0
		}
	}
	return errors.New("the machine answered, but not as a Qterm host")
}

func (f *frameReader) next() (frame, error) {
	var size [4]byte
	if _, err := io.ReadFull(f.r, size[:]); err != nil {
		return frame{}, err
	}
	n := binary.BigEndian.Uint32(size[:])
	if n > maxFrame {
		return frame{}, errFrameSize
	}
	body := make([]byte, n)
	if _, err := io.ReadFull(f.r, body); err != nil {
		return frame{}, err
	}
	var out frame
	if err := json.Unmarshal(body, &out); err != nil {
		return frame{}, fmt.Errorf("unreadable message: %w", err)
	}
	return out, nil
}

// frameWriter writes whole frames from any goroutine.
type frameWriter struct {
	mu sync.Mutex
	w  io.Writer
}

func (f *frameWriter) send(fr frame) error {
	raw, err := encodeFrame(fr)
	if err != nil {
		return err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	_, err = f.w.Write(raw)
	return err
}
