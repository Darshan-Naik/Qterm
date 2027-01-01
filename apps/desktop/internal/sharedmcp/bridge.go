package sharedmcp

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"qterm/internal/shellenv"
)

// The agent talks to a server over the network as if it ran here: each line it
// writes is sent on, and each answer comes back as a line.

const (
	helloWithin = 45 * time.Second
	// endGrace is what calls under way get once the agent is gone.
	endGrace = 3 * time.Second
	// bodyMost is only there to end a server that never stops.
	bodyMost    = 512 << 20
	errorMost   = 64 << 10
	resumesMost = 20
)

// signInsEvery is how often an agent waiting for a sign-in looks for one.
var signInsEvery = 3 * time.Second

// lostSession: the server has forgotten the session a message was sent in.
type lostSession struct{ id string }

func (lostSession) Error() string { return "The server lost the session." }

var errSilent = errors.New("The server closed the connection before it answered.")

type bridge struct {
	store  *Store
	server Server // as it is run: see expanded
	hc     *http.Client
	out    *lines
	log    func(string)
	// signInNeeded hears each time the server wants a sign-in there isn't.
	signInNeeded func()

	mu       sync.Mutex
	session  string
	version  string
	hello    *message // the agent's own, to say again in a new session
	isReady  bool     // and that it took the answer
	signedIn bool     // false while the agent is only kept company
	calls    map[string]context.CancelFunc
	stream   *oldStream

	opening sync.Mutex // one new session at a time
	work    sync.WaitGroup
}

// runHTTP serves the agent until in ends or ctx does.
func (s *Store) runHTTP(ctx context.Context, server Server, in io.Reader, out io.Writer, opts runOptions) error {
	if namesEnv(server.Config) {
		server.Config = expanded(server.Config, shellenv.Once(opts.dir))
	}
	b := &bridge{
		store: s, server: server, hc: newHTTPClient(), out: &lines{w: out}, signedIn: true, calls: map[string]context.CancelFunc{},
		signInNeeded: opts.signInNeeded,
	}
	b.log = func(text string) { fmt.Fprintln(opts.stderr, server.Name+":", b.redact(text)) }
	defer b.hc.CloseIdleConnections()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	said := make(chan []byte, 64)
	go func() {
		defer close(said)
		br := bufio.NewReaderSize(in, 64<<10)
		for {
			line, err := br.ReadBytes('\n')
			if line = bytes.TrimSpace(line); len(line) > 0 {
				select {
				case said <- line:
				case <-ctx.Done():
					return
				}
			}
			if err != nil {
				time.AfterFunc(endGrace, cancel)
				return
			}
		}
	}()
	for going := true; going; {
		select {
		case <-ctx.Done():
			going = false
		case line, more := <-said:
			if going = more; !more {
				break
			}
			messages, err := readMessages(line)
			if err != nil {
				b.log("The agent sent something that isn't a message.")
				continue
			}
			for _, m := range messages {
				b.handle(ctx, m)
			}
		}
	}
	answered := make(chan struct{})
	go func() { b.work.Wait(); close(answered) }()
	select {
	case <-answered:
	case <-ctx.Done():
	}
	cancel()
	b.leave()
	return nil
}

func (b *bridge) handle(ctx context.Context, m message) {
	b.mu.Lock()
	signedIn := b.signedIn
	b.mu.Unlock()
	switch {
	case m.Method == "initialize" && m.hasID():
		b.initialize(ctx, m)
	case !signedIn:
		b.keepCompany(m)
	case m.Method == "notifications/initialized":
		b.mu.Lock()
		b.isReady = true
		b.mu.Unlock()
		// Before anything else is asked, as the agent meant it.
		if err := b.send(ctx, m, nil); err != nil {
			b.log(err.Error())
		}
		b.listen(ctx)
	case m.Method == "notifications/cancelled":
		b.cancelled(ctx, m)
	case m.isRequest():
		ctx, done := b.call(ctx, m)
		b.work.Go(func() {
			defer done()
			if err := b.send(ctx, m, b.out.write); err != nil && ctx.Err() == nil {
				b.refuse(m, err)
			}
		})
	default:
		b.work.Go(func() {
			if err := b.send(ctx, m, nil); err != nil && ctx.Err() == nil {
				b.log(err.Error())
			}
		})
	}
}

// call is a request's own context, which the agent can end by its id.
func (b *bridge) call(ctx context.Context, m message) (context.Context, func()) {
	ctx, cancel := context.WithCancel(ctx)
	id := string(m.ID)
	b.mu.Lock()
	b.calls[id] = cancel
	b.mu.Unlock()
	return ctx, func() {
		cancel()
		b.mu.Lock()
		delete(b.calls, id)
		b.mu.Unlock()
	}
}

// cancelled ends a call. Since the handshake was dropped, hanging up is how a
// server is told; before, it is sent the message as well.
func (b *bridge) cancelled(ctx context.Context, m message) {
	var p struct {
		ID json.RawMessage `json:"requestId"`
	}
	_ = json.Unmarshal(m.Params, &p)
	b.mu.Lock()
	cancel, legacy := b.calls[string(p.ID)], b.hello != nil
	b.mu.Unlock()
	b.work.Go(func() {
		if legacy {
			_ = b.send(ctx, m, nil)
		}
		if cancel != nil {
			cancel()
		}
	})
}

func (b *bridge) redact(text string) string {
	a, _ := b.store.auth(b.server)
	return hidden(text, b.server.Config, a.AccessToken, a.RefreshToken)
}

func (b *bridge) refuse(m message, err error) {
	text := b.server.Name + ": " + clip(b.redact(err.Error()), 500)
	var signIn SignInError
	if errors.As(err, &signIn) {
		b.signInNeeded()
		text = signIn.Error()
		if m.Method == "tools/call" {
			// Where the agent is sure to read it, and can tell the user.
			b.out.write(success(m.ID, map[string]any{"isError": true, "content": []any{map[string]any{"type": "text", "text": text}}}))
			return
		}
	}
	b.out.write(failure(m.ID, codeServer, text))
}

// ── The handshake ───────────────────────────────────────────────────────────

func (b *bridge) initialize(ctx context.Context, m message) {
	b.mu.Lock()
	b.hello, b.session, b.version, b.isReady, b.signedIn = &m, "", "", false, true
	b.mu.Unlock()
	hello, cancel := context.WithTimeout(ctx, helloWithin)
	defer cancel()
	err := b.send(hello, m, b.out.write)
	var signIn SignInError
	switch {
	case err == nil || ctx.Err() != nil:
	case errors.As(err, &signIn):
		b.signInNeeded()
		b.log(err.Error())
		b.mu.Lock()
		b.signedIn = false
		b.mu.Unlock()
		var p struct {
			Version string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(m.Params, &p)
		b.out.write(success(m.ID, map[string]any{
			"protocolVersion": cmp.Or(p.Version, legacyVersion),
			"capabilities":    map[string]any{"tools": map[string]any{"listChanged": true}},
			"serverInfo":      map[string]any{"name": b.server.Name, "version": "1"},
			"instructions":    err.Error() + " It has no tools until then. If its tools are needed, tell the user.",
		}))
		go b.awaitSignIn(ctx)
	default:
		b.refuse(m, err)
	}
}

// keepCompany answers an agent while there is no sign-in: a server that failed
// to start would be dropped for the whole session, and this one may yet come.
func (b *bridge) keepCompany(m message) {
	if m.Method == "notifications/initialized" {
		b.mu.Lock()
		b.isReady = true
		b.mu.Unlock()
	}
	if !m.isRequest() {
		return
	}
	switch m.Method {
	case "ping":
		b.out.write(success(m.ID, map[string]any{}))
	case "tools/list":
		b.out.write(success(m.ID, map[string]any{"tools": []any{}}))
	case "tools/call":
		b.refuse(m, SignInError{b.server.Name})
	default:
		b.out.write(failure(m.ID, codeNoMethod, "method not found: "+m.Method))
	}
}

// awaitSignIn connects the server once the user signed in to it, and has the
// agent look at its tools again.
func (b *bridge) awaitSignIn(ctx context.Context) {
	tried, wait := "", signInsEvery
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		now, err := b.store.Get(b.server.ID)
		if err != nil || !b.store.SignedIn(now) {
			continue
		}
		a, err := b.store.auth(now)
		if err != nil || a.AccessToken == tried {
			continue
		}
		hello, cancel := context.WithTimeout(ctx, helloWithin)
		err = b.reopen(hello, "")
		cancel()
		if err != nil {
			if errors.As(err, new(SignInError)) {
				tried = a.AccessToken // no good: wait for another
			}
			wait = min(2*wait, time.Minute)
			continue
		}
		b.mu.Lock()
		b.signedIn = true
		isReady := b.isReady
		b.mu.Unlock()
		b.listen(ctx)
		if isReady {
			b.out.write([]byte(`{"jsonrpc":"2.0","method":"notifications/tools/list_changed"}`))
		}
		return
	}
}

// reopen starts a new session in place of the one that was lost, unless another
// call did already.
func (b *bridge) reopen(ctx context.Context, lost string) error {
	b.opening.Lock()
	defer b.opening.Unlock()
	b.mu.Lock()
	hello, now := b.hello, b.session
	if now == lost {
		b.session = ""
	}
	b.mu.Unlock()
	if hello == nil || now != lost {
		return nil
	}
	// The agent has had its answer, so it doesn't see this one.
	var refused error
	if err := b.pass(ctx, *hello, func(raw []byte) {
		if got, err := readMessages(raw); err == nil && len(got[0].Error) > 0 {
			refused = errors.New(plainError(got[0].Error))
		}
	}); err != nil {
		return err
	}
	if refused != nil {
		return refused
	}
	return b.pass(ctx, message{raw: ready, Method: "notifications/initialized"}, nil)
}

// leave tells the server the session is over.
func (b *bridge) leave() {
	b.mu.Lock()
	session, stream := b.session, b.stream
	b.mu.Unlock()
	if stream != nil {
		stream.close()
		return
	}
	if session == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if res, err := b.reach(ctx, http.MethodDelete, message{}, ""); err == nil {
		res.Body.Close()
	}
}

// ── Sending ─────────────────────────────────────────────────────────────────

// send passes a message on and hands what it brings back to deliver. A lost
// session is started again once.
func (b *bridge) send(ctx context.Context, m message, deliver func([]byte)) error {
	err := b.pass(ctx, m, deliver)
	var lost lostSession
	if !errors.As(err, &lost) {
		return err
	}
	if err := b.reopen(ctx, lost.id); err != nil {
		return err
	}
	return b.pass(ctx, m, deliver)
}

func (b *bridge) pass(ctx context.Context, m message, deliver func([]byte)) error {
	if b.server.Config.Type == "sse" {
		return b.postOld(ctx, m, deliver)
	}
	return b.post(ctx, m, deliver)
}

func (b *bridge) post(ctx context.Context, m message, deliver func([]byte)) error {
	res, err := b.reach(ctx, http.MethodPost, m, "")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if deliver == nil {
		deliver = func([]byte) {}
	}
	if m.Method == "initialize" {
		b.mu.Lock()
		b.session = res.Header.Get("Mcp-Session-Id")
		b.mu.Unlock()
	}
	answered := false
	take := func(raw []byte) error {
		messages, err := readMessages(raw)
		if err != nil {
			return errors.New("The server answered something that isn’t a message.")
		}
		for _, got := range messages {
			if m.isRequest() && got.isResponse() && (bytes.Equal(got.ID, m.ID) || !got.hasID()) {
				answered = true
				if !got.hasID() { // an error it couldn't tell the call of
					got.raw = mustJSON(map[string]any{"jsonrpc": "2.0", "id": m.ID, "error": got.Error})
				}
				if m.Method == "initialize" {
					b.agreed(got)
				}
			}
			deliver(got.raw)
		}
		return nil
	}

	if res.StatusCode < 200 || res.StatusCode > 299 {
		body, _ := io.ReadAll(io.LimitReader(res.Body, errorMost))
		if got, err := readMessages(body); err == nil && m.isRequest() && len(got) == 1 && len(got[0].Error) > 0 {
			if err := take([]byte(b.redact(string(body)))); err == nil {
				return nil
			}
			return errors.New(plainError(got[0].Error))
		}
		said := clip(string(body), 200)
		if said == "" || strings.HasPrefix(said, "<") { // a page for people
			return fmt.Errorf("The server answered %s.", res.Status)
		}
		return fmt.Errorf("The server answered %s: %s", res.Status, said)
	}
	if strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		last, pause := "", time.Second
		for tries := 0; ; tries++ {
			err := readEvents(res.Body, func(e event) bool {
				last = cmp.Or(e.id, last)
				if e.retry >= 0 {
					pause = time.Duration(e.retry) * time.Millisecond
				}
				if e.says() {
					if err := take(e.data); err != nil {
						b.log(err.Error())
					}
				}
				return !answered
			})
			if answered || !m.isRequest() {
				return nil
			}
			if last == "" || tries == resumesMost || ctx.Err() != nil {
				return cmp.Or(ctx.Err(), plainly(err), errSilent)
			}
			// It hung up in the middle, and can go on from there.
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(min(pause, time.Minute)):
			}
			again, err := b.reach(ctx, http.MethodGet, message{}, last)
			if err != nil {
				return err
			}
			defer again.Body.Close()
			if again.StatusCode != http.StatusOK {
				return errSilent
			}
			res = again
		}
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, bodyMost))
	if err != nil {
		return plainly(err)
	}
	if len(bytes.TrimSpace(body)) > 0 {
		if err := take(body); err != nil && m.isRequest() {
			return err
		}
	}
	if m.isRequest() && !answered {
		return errSilent
	}
	return nil
}

// agreed keeps the version a handshake ended on: every later call names it.
func (b *bridge) agreed(m message) {
	var got struct {
		Version string `json:"protocolVersion"`
	}
	_ = json.Unmarshal(m.Result, &got)
	b.mu.Lock()
	b.version = got.Version
	b.mu.Unlock()
}

// reach makes one HTTP call with everything the server is to be told, and makes
// it again where the sign-in had to be renewed. lastEvent is where a stream is
// taken up again.
func (b *bridge) reach(ctx context.Context, method string, m message, lastEvent string) (*http.Response, error) {
	b.mu.Lock()
	session, version := b.session, b.version
	b.mu.Unlock()
	newer := m.newer()
	return b.authorized(ctx, func(token string) (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, method, b.server.Config.URL, bytes.NewReader(m.raw))
		if err != nil {
			return nil, err
		}
		b.dress(req, token)
		switch method {
		case http.MethodPost:
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Accept", "application/json, text/event-stream")
		case http.MethodGet:
			req.Header.Set("Accept", "text/event-stream")
		}
		if lastEvent != "" {
			req.Header.Set("Last-Event-ID", lastEvent)
		}
		switch {
		case newer != "":
			req.Header.Set("MCP-Protocol-Version", newer)
			req.Header.Set("Mcp-Method", m.Method)
			if name := m.subject(); name != "" {
				req.Header.Set("Mcp-Name", headerValue(name))
			}
		case m.Method != "initialize":
			if session != "" {
				req.Header.Set("Mcp-Session-Id", session)
			}
			if version != "" {
				req.Header.Set("MCP-Protocol-Version", version)
			}
		}
		return req, nil
	}, session, newer == "" && m.Method != "initialize" && method != http.MethodDelete)
}

// dress gives a request the user's own headers and the sign-in.
func (b *bridge) dress(req *http.Request, token string) {
	for key, value := range b.server.Config.Headers {
		req.Header.Set(key, value)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
}

// authorized makes a call signed in. inSession says it was made in session,
// which the server may have lost.
func (b *bridge) authorized(ctx context.Context, build func(token string) (*http.Request, error), session string, inSession bool) (*http.Response, error) {
	rejected := ""
	for {
		token, err := b.store.bearer(ctx, b.hc, b.server, rejected)
		if err != nil {
			return nil, err
		}
		req, err := build(token)
		if err != nil {
			return nil, plainly(err)
		}
		res, err := staying(b.hc).Do(req)
		if err != nil {
			return nil, plainly(err)
		}
		switch res.StatusCode {
		case http.StatusUnauthorized:
			res.Body.Close()
			if token == "" && req.Header.Get("Authorization") != "" {
				return nil, errors.New("The server refused the key in its Authorization header.")
			}
			if token == "" || rejected != "" {
				return nil, SignInError{b.server.Name}
			}
			rejected = token
			continue
		case http.StatusForbidden:
			if said := readChallenge(res.Header); token != "" && said.problem == "insufficient_scope" {
				res.Body.Close()
				b.store.wants(ctx, b.server, said.scope)
				return nil, SignInError{b.server.Name}
			}
		case http.StatusNotFound:
			if inSession && session != "" {
				res.Body.Close()
				return nil, lostSession{session}
			}
		case http.StatusBadRequest:
			// What some answer for a session they don't know.
			if inSession && session != "" {
				body, _ := io.ReadAll(io.LimitReader(res.Body, errorMost))
				res.Body.Close()
				if strings.Contains(strings.ToLower(string(body)), "session") {
					return nil, lostSession{session}
				}
				res.Body = io.NopCloser(bytes.NewReader(body))
			}
		}
		return res, nil
	}
}

// staying follows a redirect only where it leads to the same server: the
// user's keys and sign-in are in the headers, and go to nobody else.
func staying(hc *http.Client) *http.Client {
	c := *hc
	c.CheckRedirect = func(next *http.Request, via []*http.Request) error {
		switch {
		case len(via) > 5:
			return errors.New("The server keeps sending Qterm elsewhere.")
		case !sameOrigin(next.URL, via[0].URL):
			return fmt.Errorf("The server sends Qterm on to %s. Use that address if it is right.", (&url.URL{Scheme: next.URL.Scheme, Host: next.URL.Host}).String())
		case next.Method != via[0].Method:
			return errors.New("The server sends Qterm to another page. Check its address.")
		}
		return nil
	}
	return &c
}

// subject is what a call is about, for the servers that want it in a header.
func (m message) subject() string {
	var p struct {
		Name string `json:"name"`
		URI  string `json:"uri"`
	}
	_ = json.Unmarshal(m.Params, &p)
	switch m.Method {
	case "tools/call", "prompts/get":
		return p.Name
	case "resources/read":
		return p.URI
	}
	return ""
}

// headerValue writes any text so that a header can carry it.
func headerValue(s string) string {
	plain := strings.TrimSpace(s) == s && !(strings.HasPrefix(s, "=?base64?") && strings.HasSuffix(s, "?="))
	for _, r := range s {
		plain = plain && (r >= 0x20 && r < 0x7f)
	}
	if plain {
		return s
	}
	return "=?base64?" + base64.StdEncoding.EncodeToString([]byte(s)) + "?="
}

// ── What the server says by itself ──────────────────────────────────────────

// listen passes on what the server sends outside any call, for as long as the
// session lasts. Many have nothing to say, and refuse.
func (b *bridge) listen(ctx context.Context) {
	b.mu.Lock()
	session, legacy := b.session, b.hello != nil
	b.mu.Unlock()
	if !legacy || b.server.Config.Type == "sse" {
		return
	}
	go func() {
		last, wait := "", time.Second
		for ctx.Err() == nil {
			res, err := b.reach(ctx, http.MethodGet, message{}, last)
			if errors.As(err, new(SignInError)) {
				return
			}
			if errors.As(err, new(lostSession)) {
				if b.reopen(ctx, session) != nil {
					return
				}
				b.mu.Lock()
				session = b.session
				b.mu.Unlock()
				last = ""
			}
			began := time.Now()
			if err == nil {
				if res.StatusCode != http.StatusOK || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
					res.Body.Close()
					return
				}
				_ = readEvents(res.Body, func(e event) bool {
					last = cmp.Or(e.id, last)
					if e.says() {
						if messages, err := readMessages(e.data); err == nil {
							for _, m := range messages {
								b.out.write(m.raw)
							}
						}
					}
					return true
				})
				res.Body.Close()
			}
			// One that hangs up at once isn't asked again and again.
			if wait = min(2*wait, time.Minute); time.Since(began) > 10*time.Second {
				wait = time.Second
			}
			select {
			case <-ctx.Done():
			case <-time.After(wait):
			}
		}
	}()
}
