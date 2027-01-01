package sharedmcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const pagesMost = 20

var checkWithin = 20 * time.Second

// Ask connects to a server the way an agent would and says how that went, and
// whether the server has a sign-in.
func (s *Store) Ask(ctx context.Context, server Server) (Check, bool) {
	ctx, cancel := context.WithTimeout(ctx, checkWithin)
	defer cancel()
	before := s.SignedIn(server)
	asIn, toServer := io.Pipe()
	fromServer, asOut := io.Pipe()
	said := &tail{}
	var wantsSignIn atomic.Bool
	over := make(chan error, 1)
	go func() {
		_, err := s.run(ctx, server.ID, asIn, asOut, runOptions{
			dir: homeDir(), stderr: said, signInNeeded: func() { wantsSignIn.Store(true) },
		})
		asOut.Close()
		asIn.Close()
		over <- err
	}()
	unstick := context.AfterFunc(ctx, func() { fromServer.CloseWithError(ctx.Err()); asIn.CloseWithError(ctx.Err()) })
	defer unstick()

	tools, err := (&asker{w: toServer, r: bufio.NewReaderSize(fromServer, 64<<10)}).tools()
	inTime := ctx.Err() == nil
	toServer.Close()
	// What it still has to say is nobody's.
	go func() { _, _ = io.Copy(io.Discard, fromServer) }()
	if err != nil {
		select {
		case <-over: // its last words are in by then
		case <-time.After(300 * time.Millisecond):
		}
	}

	check := Check{Status: StatusConnected, At: time.Now().UnixMilli(), Tools: tools}
	switch {
	case wantsSignIn.Load(), before && !s.SignedIn(server): // or signed out meanwhile
		check.Status, check.Detail, check.Tools = StatusNeedsAuth, "", nil
		return check, true
	case err == nil:
		return check, s.SignedIn(server)
	case !inTime:
		check.Status, check.Detail = StatusFailed, fmt.Sprintf("It didn’t answer within %d seconds.", int(checkWithin.Seconds()))
		if !server.Config.Remote() {
			check.Detail += " One that installs itself first can take longer. Try again."
		}
	default:
		check.Status, check.Detail = StatusFailed, err.Error()
		if last := said.last(); last != "" && !server.Config.Remote() && errors.Is(err, io.EOF) {
			check.Detail = last
		}
	}
	a, _ := s.auth(server)
	check.Tools, check.Detail = nil, clip(hidden(check.Detail, server.Config, a.AccessToken, a.RefreshToken), 400)
	return check, server.OAuth
}

// asker is an agent, as far as listing a server's tools takes.
type asker struct {
	w    io.Writer
	r    *bufio.Reader
	next int
	// meta goes with every call to a server from after the handshake.
	meta map[string]any
}

func (a *asker) tools() ([]Tool, error) {
	a.next++
	_, err := a.answerTo(helloFor(fmt.Sprint(a.next), legacyVersion))
	var no answerError
	if errors.As(err, &no) {
		// It may be one that has no handshake any more.
		a.meta = map[string]any{
			metaVersion: protocolVersion, "io.modelcontextprotocol/clientCapabilities": map[string]any{},
			"io.modelcontextprotocol/clientInfo": map[string]any{"name": clientName, "version": "1"},
		}
		if _, newer := a.ask("server/discover", nil); newer != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	} else if _, err := a.w.Write(append(ready, '\n')); err != nil {
		return nil, err
	}
	out := []Tool{}
	cursor := ""
	for range pagesMost {
		params := map[string]any{}
		if cursor != "" {
			params["cursor"] = cursor
		}
		raw, err := a.ask("tools/list", params)
		if errors.As(err, &no) && no.code == codeNoMethod {
			return out, nil // it only has other things to offer
		}
		if err != nil {
			return nil, err
		}
		var page struct {
			Tools []Tool `json:"tools"`
			Next  string `json:"nextCursor"`
		}
		if json.Unmarshal(raw, &page) != nil {
			return nil, errors.New("Its list of tools can’t be read.")
		}
		out = append(out, page.Tools...)
		if cursor = page.Next; cursor == "" {
			break
		}
	}
	return out, nil
}

type answerError struct {
	code int
	text string
}

func (e answerError) Error() string { return e.text }

func (a *asker) ask(method string, params map[string]any) (json.RawMessage, error) {
	if params == nil {
		params = map[string]any{}
	}
	if a.meta != nil {
		params["_meta"] = a.meta
	}
	a.next++
	return a.answerTo(mustJSON(map[string]any{"jsonrpc": "2.0", "id": a.next, "method": method, "params": params}))
}

// answerTo sends a call and reads on until its answer.
func (a *asker) answerTo(call []byte) (json.RawMessage, error) {
	if _, err := a.w.Write(append(call, '\n')); err != nil {
		return nil, io.EOF
	}
	id := fmt.Sprint(a.next)
	for {
		line, err := a.r.ReadBytes('\n')
		if err != nil {
			return nil, err
		}
		messages, err := readMessages(line)
		if err != nil {
			continue // a server that prints more than messages is still one
		}
		for _, m := range messages {
			switch {
			case m.isRequest():
				// It wants something of an agent this isn't.
				if _, err := a.w.Write(append(failure(m.ID, codeNoMethod, "method not found"), '\n')); err != nil {
					return nil, io.EOF
				}
			case m.isResponse() && string(m.ID) == id:
				if len(m.Error) > 0 {
					var e struct {
						Code int `json:"code"`
					}
					_ = json.Unmarshal(m.Error, &e)
					return nil, answerError{e.Code, plainError(m.Error)}
				}
				return m.Result, nil
			}
		}
	}
}

// tail keeps the end of what a command printed about itself.
type tail struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if over := len(t.buf) - 4096; over > 0 {
		t.buf = append(t.buf[:0], t.buf[over:]...)
	}
	return len(p), nil
}

// last is its last few lines.
func (t *tail) last() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	rows := bytes.Split(bytes.TrimSpace(t.buf), []byte("\n"))
	return strings.TrimSpace(string(bytes.Join(rows[max(0, len(rows)-4):], []byte(" "))))
}
