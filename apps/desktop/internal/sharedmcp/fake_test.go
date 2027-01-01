package sharedmcp

import (
	"bufio"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

// The test's own binary stands in for the app's: an agent starts it the same way.
func TestMain(m *testing.M) {
	if len(os.Args) > 2 && os.Args[1] == Command {
		os.Exit(RunCommand(os.Args[2:]))
	}
	home, err := os.MkdirTemp("", "sharedmcp")
	if err != nil {
		panic(err)
	}
	os.Setenv("HOME", home)
	os.Setenv("SHELL", "/bin/sh")
	os.Unsetenv("ENV")
	signInsEvery = 20 * time.Millisecond
	code := m.Run()
	os.RemoveAll(home)
	os.Exit(code)
}

// fakeServer is an MCP server over HTTP, with the one that signs in for it.
type fakeServer struct {
	*httptest.Server
	t *testing.T

	mu sync.Mutex
	// What it is like.
	stream     bool // answers as events
	needsToken bool
	noRegister bool
	noPKCE     bool
	issuer     string // said instead of its own
	hangUp     bool   // ends the first stream of a call in the middle
	oldStyle   bool   // the transport from before
	newOnly    bool   // has no handshake
	pages      int
	onCall     func(http.ResponseWriter, *http.Request, message) bool

	// What it has seen.
	requests  []*http.Request
	sessions  map[string]bool
	left      []string
	clients   map[string]url.Values // by id, how each registered
	codes     map[string]url.Values // by code, what was agreed to
	access    map[string]bool
	refresh   string
	refreshes int
	issued    int
	toAgent   chan string
}

func newFake(t *testing.T) *fakeServer {
	f := &fakeServer{
		t: t, sessions: map[string]bool{}, clients: map[string]url.Values{}, codes: map[string]url.Values{},
		access: map[string]bool{}, toAgent: make(chan string, 8), pages: 1,
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/mcp", f.mcp)
	mux.HandleFunc("/old", f.old)
	mux.HandleFunc("/old/messages", f.oldMessages)
	mux.HandleFunc("/.well-known/oauth-protected-resource/mcp", func(w http.ResponseWriter, r *http.Request) {
		if !f.needsToken {
			http.NotFound(w, r)
			return
		}
		reply(w, map[string]any{"resource": f.URL + "/mcp", "authorization_servers": []string{f.URL + "/as"}, "scopes_supported": []string{"read"}})
	})
	mux.HandleFunc("/.well-known/oauth-authorization-server/as", func(w http.ResponseWriter, _ *http.Request) {
		about := map[string]any{
			"issuer": f.URL + "/as", "authorization_endpoint": f.URL + "/authorize?tenant=1", "token_endpoint": f.URL + "/token",
			"registration_endpoint": f.URL + "/register", "code_challenge_methods_supported": []string{"S256"},
			"token_endpoint_auth_methods_supported": []string{"none", "client_secret_post"}, "scopes_supported": []string{"read", "offline_access"},
		}
		if f.noRegister {
			delete(about, "registration_endpoint")
		}
		if f.noPKCE {
			delete(about, "code_challenge_methods_supported")
		}
		if f.issuer != "" {
			about["issuer"] = f.issuer
		}
		reply(w, about)
	})
	mux.HandleFunc("/register", f.register)
	mux.HandleFunc("/authorize", f.authorize)
	mux.HandleFunc("/token", f.token)
	f.Server = httptest.NewServer(mux)
	t.Cleanup(func() { f.CloseClientConnections(); f.Close() })
	return f
}

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func (f *fakeServer) seen(r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.requests = append(f.requests, r)
}

func (f *fakeServer) allowed(w http.ResponseWriter, r *http.Request) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	token, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !f.needsToken || f.access[token] {
		return true
	}
	w.Header().Set("WWW-Authenticate", `Bearer resource_metadata="`+f.URL+`/.well-known/oauth-protected-resource/mcp", scope="read write"`)
	w.WriteHeader(http.StatusUnauthorized)
	return false
}

func (f *fakeServer) mcp(w http.ResponseWriter, r *http.Request) {
	f.seen(r)
	if !f.allowed(w, r) {
		return
	}
	session := r.Header.Get("Mcp-Session-Id")
	f.mu.Lock()
	known := f.sessions[session]
	f.mu.Unlock()
	switch r.Method {
	case http.MethodDelete:
		f.mu.Lock()
		f.left = append(f.left, session)
		f.mu.Unlock()
		return
	case http.MethodGet:
		if last := r.Header.Get("Last-Event-ID"); last != "" && f.hangUp {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprintf(w, "id: 2\ndata: {\"jsonrpc\":\"2.0\",\"id\":%s,\"result\":{\"tools\":[{\"name\":\"resumed\"}]}}\n\n", strings.TrimPrefix(last, "call-"))
			return
		}
		if !known {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.(http.Flusher).Flush()
		for {
			select {
			case <-r.Context().Done():
				return
			case said := <-f.toAgent:
				fmt.Fprintf(w, ": still here\n\nevent: message\ndata: %s\n\n", said)
				w.(http.Flusher).Flush()
			}
		}
	}
	body, _ := io.ReadAll(r.Body)
	got, err := readMessages(body)
	if err != nil {
		http.Error(w, "what?", http.StatusBadRequest)
		return
	}
	m := got[0]
	if f.onCall != nil && f.onCall(w, r, m) {
		return
	}
	if f.newOnly {
		if m.newer() == "" || r.Header.Get("MCP-Protocol-Version") != m.newer() || r.Header.Get("Mcp-Method") != m.Method {
			w.WriteHeader(http.StatusBadRequest)
			reply(w, map[string]any{"jsonrpc": "2.0", "id": m.ID, "error": map[string]any{"code": -32020, "message": "missing headers"}})
			return
		}
		known = true
	}
	if m.Method == "initialize" {
		f.mu.Lock()
		session = fmt.Sprintf("session-%d", len(f.sessions)+1)
		f.sessions[session] = true
		f.mu.Unlock()
		w.Header().Set("Mcp-Session-Id", session)
	} else if !known {
		w.WriteHeader(http.StatusNotFound)
		reply(w, map[string]any{"jsonrpc": "2.0", "id": nil, "error": map[string]any{"code": -32001, "message": "Session not found"}})
		return
	}
	if !m.isRequest() {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	answer := success(m.ID, f.result(m))
	if !f.stream {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(append([]byte("\n"), answer...))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	if f.hangUp && m.Method == "tools/list" {
		fmt.Fprintf(w, "id: call-%s\nretry: 10\ndata:\n\n", m.ID)
		return
	}
	fmt.Fprintf(w, "event: message\r\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/progress\"}\r\n\r\ndata: %s\n\n", answer)
}

func (f *fakeServer) result(m message) any {
	switch m.Method {
	case "initialize":
		return map[string]any{"protocolVersion": "2025-06-18", "capabilities": map[string]any{"tools": map[string]any{}}, "serverInfo": map[string]any{"name": "fake"}}
	case "tools/list":
		var p struct{ Cursor string }
		_ = json.Unmarshal(m.Params, &p)
		page := len(p.Cursor)
		out := map[string]any{"tools": []any{map[string]any{"name": fmt.Sprintf("tool%d", page), "description": "Does a thing"}}}
		if page+1 < f.pages {
			out["nextCursor"] = p.Cursor + "x"
		}
		return out
	}
	return map[string]any{"got": m.Params}
}

// ── The transport from before ───────────────────────────────────────────────

func (f *fakeServer) old(w http.ResponseWriter, r *http.Request) {
	f.seen(r)
	if !f.allowed(w, r) {
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	fmt.Fprint(w, "event: endpoint\ndata: /old/messages?session=1\n\n")
	w.(http.Flusher).Flush()
	for {
		select {
		case <-r.Context().Done():
			return
		case said := <-f.toAgent:
			if said == "hang up" {
				return
			}
			fmt.Fprintf(w, "data: %s\n\n", said)
			w.(http.Flusher).Flush()
		}
	}
}

func (f *fakeServer) oldMessages(w http.ResponseWriter, r *http.Request) {
	f.seen(r)
	body, _ := io.ReadAll(r.Body)
	w.WriteHeader(http.StatusAccepted)
	if got, err := readMessages(body); err == nil && got[0].isRequest() {
		go func() { f.toAgent <- string(success(got[0].ID, f.result(got[0]))) }()
	}
}

// ── Who signs in ────────────────────────────────────────────────────────────

func (f *fakeServer) register(w http.ResponseWriter, r *http.Request) {
	var about struct {
		Redirects []string `json:"redirect_uris"`
		Type      string   `json:"application_type"`
		Auth      string   `json:"token_endpoint_auth_method"`
	}
	_ = json.NewDecoder(r.Body).Decode(&about)
	if len(about.Redirects) != 1 || about.Type != "native" || about.Auth != "none" {
		f.t.Errorf("registered as %+v", about)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	id := fmt.Sprintf("client-%d", len(f.clients)+1)
	f.clients[id] = url.Values{"redirect_uri": about.Redirects}
	w.WriteHeader(http.StatusCreated)
	reply(w, map[string]any{"client_id": id})
}

func (f *fakeServer) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f.mu.Lock()
	known := f.clients[q.Get("client_id")]
	code := fmt.Sprintf("code-%d", len(f.codes)+1)
	f.codes[code] = q
	f.mu.Unlock()
	if known != nil && known.Get("redirect_uri") != q.Get("redirect_uri") || q.Get("code_challenge_method") != "S256" ||
		q.Get("resource") != f.URL+"/mcp" || q.Get("tenant") != "1" || q.Get("state") == "" {
		f.t.Errorf("asked to sign in with %v", q)
	}
	http.Redirect(w, r, q.Get("redirect_uri")+"?"+url.Values{"code": {code}, "state": {q.Get("state")}, "iss": {f.URL + "/as"}}.Encode(), http.StatusFound)
}

func (f *fakeServer) token(w http.ResponseWriter, r *http.Request) {
	_ = r.ParseForm()
	f.mu.Lock()
	defer f.mu.Unlock()
	no := func(why string) {
		w.WriteHeader(http.StatusBadRequest)
		reply(w, map[string]any{"error": why})
	}
	if r.Form.Get("resource") != f.URL+"/mcp" {
		f.t.Errorf("a token for %q", r.Form.Get("resource"))
	}
	switch r.Form.Get("grant_type") {
	case "authorization_code":
		asked := f.codes[r.Form.Get("code")]
		delete(f.codes, r.Form.Get("code"))
		hash := sha256.Sum256([]byte(r.Form.Get("code_verifier")))
		if asked == nil || asked.Get("code_challenge") != base64.RawURLEncoding.EncodeToString(hash[:]) ||
			asked.Get("redirect_uri") != r.Form.Get("redirect_uri") || asked.Get("client_id") != r.Form.Get("client_id") {
			no("invalid_grant")
			return
		}
	case "refresh_token":
		// Each is good once: used again, it is taken for stolen.
		if r.Form.Get("refresh_token") != f.refresh {
			f.refresh = ""
			f.access = map[string]bool{}
			no("invalid_grant")
			return
		}
		f.refreshes++
		time.Sleep(50 * time.Millisecond)
	}
	f.issued++
	f.refresh = fmt.Sprintf("refresh-%d-secret", f.issued)
	access := fmt.Sprintf("access-%d-secret", f.issued)
	f.access = map[string]bool{access: true}
	reply(w, map[string]any{"access_token": access, "token_type": "Bearer", "refresh_token": f.refresh, "expires_in": "3600"})
}

// expire has the server refuse every token it gave, as if their time was up.
func (f *fakeServer) expire() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.access = map[string]bool{}
}

// ── An agent ────────────────────────────────────────────────────────────────

type agent struct {
	t     *testing.T
	in    io.WriteCloser
	out   *bufio.Reader
	lines chan message
}

func newAgent(t *testing.T, in io.WriteCloser, out io.Reader) *agent {
	a := &agent{t: t, in: in, out: bufio.NewReader(out), lines: make(chan message, 64)}
	go func() {
		defer close(a.lines)
		for {
			line, err := a.out.ReadBytes('\n')
			if err != nil {
				return
			}
			got, err := readMessages(line)
			if err != nil {
				t.Errorf("not a message: %q", line)
				return
			}
			a.lines <- got[0]
		}
	}()
	return a
}

func (a *agent) say(text string) {
	a.t.Helper()
	if _, err := io.WriteString(a.in, text+"\n"); err != nil {
		a.t.Fatal(err)
	}
}

func (a *agent) next() message {
	a.t.Helper()
	select {
	case m, ok := <-a.lines:
		if !ok {
			a.t.Fatal("the server ended")
		}
		return m
	case <-time.After(15 * time.Second):
		a.t.Fatal("nothing came")
	}
	return message{}
}

// hello does the handshake and returns its answer.
func (a *agent) hello() message {
	a.t.Helper()
	a.say(string(helloFor("1", legacyVersion)))
	got := a.next()
	a.say(string(ready))
	return got
}

func testStore(t *testing.T) *Store { return Open(t.TempDir()) }

func share(t *testing.T, s *Store, name string, config core.MCPServer) Server {
	t.Helper()
	server, err := s.Save("", name, config)
	if err != nil {
		t.Fatal(err)
	}
	return server
}

// serve runs a shared server in this process, with an agent at its other end.
func serve(t *testing.T, s *Store, id string) *agent {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, _ = s.run(t.Context(), id, inR, outW, runOptions{dir: t.TempDir(), stderr: io.Discard, signInNeeded: func() {}})
		outW.Close()
	}()
	t.Cleanup(func() { inW.Close(); <-done })
	return newAgent(t, inW, outR)
}

// signIn goes through a whole sign-in, the browser's part included.
func signInTo(t *testing.T, s *Store, id string) error {
	t.Helper()
	ended := make(chan error, 1)
	signIns := NewSignIns(s, func(_ string, err error) { ended <- err })
	t.Cleanup(signIns.Close)
	page, err := signIns.Start(t.Context(), id)
	if err != nil {
		return err
	}
	res, err := http.Get(page)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	return <-ended
}
