package sharedmcp

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"

	"github.com/google/uuid"
)

// The transport from before streamable HTTP, which some servers still have: one
// stream brings everything the server says, and names an address to send to.

type oldStream struct {
	endpoint string
	end      context.CancelFunc
	gone     chan struct{} // closed once the stream is

	mu      sync.Mutex
	waiting map[string]chan message
}

func (s *oldStream) close() { s.end() }

func (s *oldStream) wait(id string) chan message {
	ch := make(chan message, 1)
	s.mu.Lock()
	s.waiting[id] = ch
	s.mu.Unlock()
	return ch
}

// take is who waits for an answer, nil when nobody does.
func (s *oldStream) take(id string) chan message {
	s.mu.Lock()
	defer s.mu.Unlock()
	ch := s.waiting[id]
	delete(s.waiting, id)
	return ch
}

func (b *bridge) openOld(ctx context.Context) (*oldStream, error) {
	life, end := context.WithCancel(context.Background())
	// Until it is open, it lasts no longer than who asked for it.
	stop := context.AfterFunc(ctx, end)
	defer stop()
	res, err := b.authorized(life, func(token string) (*http.Request, error) {
		req, err := http.NewRequestWithContext(life, http.MethodGet, b.server.Config.URL, nil)
		if err != nil {
			return nil, err
		}
		b.dress(req, token)
		req.Header.Set("Accept", "text/event-stream")
		return req, nil
	}, "", false)
	if err != nil {
		end()
		return nil, err
	}
	if res.StatusCode != http.StatusOK || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		res.Body.Close()
		end()
		return nil, fmt.Errorf("The server answered %s, and no stream.", res.Status)
	}
	st := &oldStream{end: end, gone: make(chan struct{}), waiting: map[string]chan message{}}
	endpoint := make(chan string, 1)
	go func() {
		defer close(st.gone)
		defer end()
		defer res.Body.Close()
		_ = readEvents(res.Body, func(e event) bool {
			if e.kind == "endpoint" {
				select {
				case endpoint <- string(e.data):
				default:
				}
				return true
			}
			if !e.says() {
				return true
			}
			messages, err := readMessages(e.data)
			if err != nil {
				b.log("The server sent something that isn't a message.")
			}
			for _, m := range messages {
				if m.isResponse() {
					if ch := st.take(string(m.ID)); ch != nil {
						ch <- m
						continue
					}
				}
				b.out.write(m.raw)
			}
			return true
		})
	}()
	select {
	case said := <-endpoint:
		base, err := url.Parse(b.server.Config.URL)
		if err == nil {
			var at *url.URL
			if at, err = base.Parse(strings.TrimSpace(said)); err == nil && !sameOrigin(at, base) {
				err = errors.New("The server wants its messages sent to another address than its own.")
			}
			if err == nil {
				st.endpoint = at.String()
				return st, nil
			}
		}
		end()
		return nil, plainly(err)
	case <-st.gone:
		return nil, errSilent
	case <-ctx.Done():
		end()
		return nil, plainly(ctx.Err())
	}
}

func (b *bridge) postOld(ctx context.Context, m message, deliver func([]byte)) error {
	if m.Method == "initialize" {
		st, err := b.openOld(ctx)
		if err != nil {
			return err
		}
		b.mu.Lock()
		before := b.stream
		b.stream, b.session = st, uuid.NewString()
		b.mu.Unlock()
		if before != nil {
			before.close()
		}
	}
	b.mu.Lock()
	st, session, begun := b.stream, b.session, b.hello != nil
	b.mu.Unlock()
	if !begun {
		return errors.New("The server needs a handshake first.")
	}
	if st == nil {
		return lostSession{session}
	}
	select {
	case <-st.gone:
		return lostSession{session}
	default:
	}
	var answer chan message
	if m.isRequest() {
		answer = st.wait(string(m.ID))
		defer st.take(string(m.ID))
	}
	res, err := b.authorized(ctx, func(token string) (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, st.endpoint, bytes.NewReader(m.raw))
		if err != nil {
			return nil, err
		}
		b.dress(req, token)
		req.Header.Set("Content-Type", "application/json")
		return req, nil
	}, session, m.Method != "initialize")
	if err != nil {
		return err
	}
	body, _ := io.ReadAll(io.LimitReader(res.Body, errorMost))
	res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return fmt.Errorf("The server answered %s: %s", res.Status, clip(string(body), 200))
	}
	if answer == nil {
		return nil
	}
	select {
	case got := <-answer:
		if m.Method == "initialize" {
			b.agreed(got)
		}
		if deliver != nil {
			deliver(got.raw)
		}
		return nil
	case <-st.gone:
		return errSilent
	case <-ctx.Done():
		return ctx.Err()
	}
}
