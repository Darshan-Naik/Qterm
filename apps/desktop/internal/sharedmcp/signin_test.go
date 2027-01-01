package sharedmcp

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"qterm/internal/agentcli/core"
)

func lockedFake(t *testing.T) (*fakeServer, *Store, Server) {
	t.Helper()
	f := newFake(t)
	f.needsToken = true
	s := testStore(t)
	return f, s, share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp"})
}

func TestSigningInOnceServesEveryAgent(t *testing.T) {
	f, s, server := lockedFake(t)
	check, oauth := s.Ask(t.Context(), server)
	if check.Status != StatusNeedsAuth || !oauth {
		t.Fatalf("check = %+v, oauth %v", check, oauth)
	}
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	// What the server asked for, and what keeps it signed in.
	for _, r := range f.clients {
		if !strings.HasPrefix(r.Get("redirect_uri"), "http://127.0.0.1:") {
			t.Errorf("registered %v", r)
		}
	}
	a, err := s.auth(server)
	if err != nil || a.Scope != "read write offline_access" {
		t.Fatalf("auth = %+v, %v", a, err)
	}
	if got, _ := s.Get(server.ID); !got.OAuth || !s.SignedIn(got) {
		t.Fatal("not signed in")
	}
	if check, oauth := s.Ask(t.Context(), server); check.Status != StatusConnected || !oauth {
		t.Fatalf("check = %+v", check)
	}
	for _, at := range []string{s.serversPath(), s.authPath(server.ID)} {
		if st, err := os.Stat(at); err != nil || st.Mode().Perm() != 0o600 {
			t.Errorf("%s: %v, %v", at, st, err)
		}
	}
	if st, _ := os.Stat(s.dir); st.Mode().Perm() != 0o700 {
		t.Errorf("the folder is %v", st.Mode())
	}
	if err := s.SignOut(server.ID); err != nil {
		t.Fatal(err)
	}
	if check, _ := s.Ask(t.Context(), server); check.Status != StatusNeedsAuth || s.SignedIn(server) {
		t.Fatalf("signed out, check = %+v", check)
	}
}

func TestAnAgentWaitsForTheSignIn(t *testing.T) {
	_, s, server := lockedFake(t)
	a := serve(t, s, server.ID)
	if got := a.hello(); !strings.Contains(string(got.Result), "sign in to Fake in Qterm") {
		t.Fatalf("answered %s", got.raw)
	}
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if got := a.next(); string(got.Result) != `{"tools":[]}` {
		t.Fatalf("answered %s", got.raw)
	}
	a.say(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"t"}}`)
	if got := a.next(); !strings.Contains(string(got.Result), "Authentication required") {
		t.Fatalf("answered %s", got.raw)
	}
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	if got := a.next(); got.Method != "notifications/tools/list_changed" {
		t.Fatalf("got %s", got.raw)
	}
	a.say(`{"jsonrpc":"2.0","id":4,"method":"tools/list"}`)
	if got := a.next(); !strings.Contains(string(got.Result), "tool0") {
		t.Fatalf("answered %s", got.raw)
	}
}

func TestARefusedTokenIsRenewedAndTheCallMadeAgain(t *testing.T) {
	f, s, server := lockedFake(t)
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	a := serve(t, s, server.ID)
	a.hello()
	f.expire()
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if got := a.next(); !strings.Contains(string(got.Result), "tool0") {
		t.Fatalf("answered %s", got.raw)
	}
	if f.refreshes != 1 {
		t.Fatalf("renewed %d times", f.refreshes)
	}
	// Once it can't be renewed, a call says what to do.
	f.mu.Lock()
	f.refresh = "another"
	f.mu.Unlock()
	f.expire()
	a.say(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"t"}}`)
	if got := a.next(); !strings.Contains(string(got.Result), "sign in to Fake") || !strings.Contains(string(got.Result), `"isError":true`) {
		t.Fatalf("answered %s", got.raw)
	}
	if s.SignedIn(server) {
		t.Fatal("still counts as signed in")
	}
}

// Every agent's process has the same sign-in, and a refresh token is good once.
func TestProcessesRenewATokenOnce(t *testing.T) {
	f, s, server := lockedFake(t)
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	dataDir := filepath.Dir(s.dir)
	agents := make([]*agent, 6)
	for i := range agents {
		cmd := exec.CommandContext(t.Context(), os.Args[0], Command, server.ID)
		cmd.Env = append(os.Environ(), EnvDataDir+"="+dataDir)
		in, _ := cmd.StdinPipe()
		out, _ := cmd.StdoutPipe()
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		agents[i] = newAgent(t, in, out)
		agents[i].hello()
	}
	for round := 1; round <= 3; round++ {
		f.expire()
		var all sync.WaitGroup
		for _, a := range agents {
			all.Go(func() {
				a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
				if got := a.next(); !strings.Contains(string(got.Result), "tool0") {
					t.Errorf("answered %s", got.raw)
				}
			})
		}
		all.Wait()
		f.mu.Lock()
		if f.refreshes != round {
			t.Errorf("round %d: renewed %d times", round, f.refreshes)
		}
		f.mu.Unlock()
	}
	for _, a := range agents {
		a.in.Close()
	}
}

func TestASignInIsHeardOnlyFromTheOneAsked(t *testing.T) {
	f, s, server := lockedFake(t)
	var ended []error
	signIns := NewSignIns(s, func(_ string, err error) { ended = append(ended, err) })
	defer signIns.Close()
	start := func() url.Values {
		t.Helper()
		page, err := signIns.Start(t.Context(), server.ID)
		if err != nil {
			t.Fatal(err)
		}
		u, _ := url.Parse(page)
		return u.Query()
	}
	get := func(address string) (int, string) {
		t.Helper()
		res, err := http.Get(address)
		if err != nil {
			return 0, err.Error()
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	q := start()
	back := q.Get("redirect_uri")
	if code, _ := get(back + "?code=x&state=guess"); code != http.StatusBadRequest {
		t.Fatalf("a guessed state got %d", code)
	}
	if code, _ := get(strings.TrimSuffix(back, "callback") + "?state=" + q.Get("state")); code != http.StatusNotFound {
		t.Fatalf("another page got %d", code)
	}
	if len(ended) != 0 {
		t.Fatalf("ended with %v", ended)
	}
	// Another sign-in's answer, and what it says is not repeated.
	if _, page := get(back + "?error=%3Cb%3Eevil&iss=https://evil.example&state=" + q.Get("state")); strings.Contains(page, "evil") {
		t.Fatalf("page = %s", page)
	}
	if len(ended) != 1 || !strings.Contains(ended[0].Error(), "another sign-in") {
		t.Fatalf("ended with %v", ended)
	}
	// It is heard once.
	if err := signIns.Finish(t.Context(), server.ID, back+"?code=x&state="+q.Get("state")); !errors.Is(err, errNoSignInGoing) {
		t.Fatalf("err = %v", err)
	}

	q = start()
	issuer := url.QueryEscape(f.URL + "/as")
	if err := signIns.Finish(t.Context(), server.ID, q.Get("redirect_uri")+"?error=access_denied&iss="+issuer+"&state="+q.Get("state")); err == nil || !strings.Contains(err.Error(), "declined") {
		t.Fatalf("err = %v", err)
	}
	// A code nobody gave.
	q = start()
	if err := signIns.Finish(t.Context(), server.ID, q.Get("redirect_uri")+"?code=made-up&iss="+issuer+"&state="+q.Get("state")); err == nil || !strings.Contains(err.Error(), "invalid_grant") {
		t.Fatalf("err = %v", err)
	}
	if s.SignedIn(server) {
		t.Fatal("signed in by none of them")
	}
}

func TestASignInPastedFromAnotherComputer(t *testing.T) {
	_, s, server := lockedFake(t)
	signIns := NewSignIns(s, func(string, error) {})
	defer signIns.Close()
	page, err := signIns.Start(t.Context(), server.ID)
	if err != nil {
		t.Fatal(err)
	}
	// The browser is sent back to an address it can't open.
	browser := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := browser.Get(page)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if err := signIns.Finish(t.Context(), server.ID, "https://example.com/"); err == nil {
		t.Fatal("took any address")
	}
	if err := signIns.Finish(t.Context(), server.ID, " "+res.Header.Get("Location")+"\n"); err != nil {
		t.Fatal(err)
	}
	if !s.SignedIn(server) {
		t.Fatal("not signed in")
	}
}

func TestASignInThatIsntSafeIsRefused(t *testing.T) {
	for want, change := range map[string]func(*fakeServer){
		"belongs to someone else": func(f *fakeServer) { f.issuer = "https://honest.example" },
		"PKCE":                    func(f *fakeServer) { f.noPKCE = true },
		"client ID":               func(f *fakeServer) { f.noRegister = true },
	} {
		f, s, server := lockedFake(t)
		change(f)
		if err := signInTo(t, s, server.ID); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("err = %v, want %q", err, want)
		}
	}
	local, _ := url.Parse("http://127.0.0.1:1/mcp")
	away, _ := url.Parse("https://mcp.example.com/mcp")
	for address, from := range map[string]*url.URL{
		"http://example.com/token": away, "http://127.0.0.1/token": away, "file:///etc/passwd": local,
		"javascript:alert(1)": local, "http://example.com/x": local,
	} {
		if _, err := secure(address, from); err == nil {
			t.Errorf("%s is taken from %s", address, from)
		}
	}
	for resource, ok := range map[string]bool{
		"https://mcp.example.com": true, "https://mcp.example.com/mcp": true, "https://MCP.example.com:443/": true,
		"https://mcp.example.com/mc": false, "https://evil.example/mcp": false, "http://mcp.example.com/mcp": false,
	} {
		if covers(resource, away) != ok {
			t.Errorf("covers(%s) = %v", resource, !ok)
		}
	}
}

func TestTheUsersOwnClientIsShownToOneIssuerOnly(t *testing.T) {
	f, s, server := lockedFake(t)
	f.noRegister = true
	server, err := s.Save(server.ID, server.Name, core.MCPServer{URL: server.Config.URL, ClientID: "mine", ClientSecret: "hush-hush"})
	if err != nil {
		t.Fatal(err)
	}
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	if a, _ := s.auth(server); a.Method != authPost || a.ClientID != "mine" {
		t.Fatalf("signed in as %+v", a.client)
	}
	// A page that knows nothing of it sends it back without.
	if kept, err := s.Save(server.ID, "Renamed", core.MCPServer{URL: server.Config.URL}); err != nil || kept.Config.ClientSecret != "hush-hush" || !s.SignedIn(kept) {
		t.Fatalf("kept %+v, %v", kept, err)
	}
	if err := s.edit(server.ID, func(o *Server) { o.ClientIssuer = "https://before.example" }); err != nil {
		t.Fatal(err)
	}
	if err := signInTo(t, s, server.ID); err == nil || !strings.Contains(err.Error(), "somewhere else") {
		t.Fatalf("err = %v", err)
	}
}

func TestMoreIsAskedForWhenACallWantsIt(t *testing.T) {
	f, s, server := lockedFake(t)
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	f.onCall = func(w http.ResponseWriter, _ *http.Request, m message) bool {
		if m.Method != "tools/call" {
			return false
		}
		w.Header().Set("WWW-Authenticate", `Bearer error="insufficient_scope", scope="admin"`)
		w.WriteHeader(http.StatusForbidden)
		return true
	}
	a := serve(t, s, server.ID)
	a.hello()
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"t"}}`)
	if got := a.next(); !strings.Contains(string(got.Result), "sign in to Fake") {
		t.Fatalf("answered %s", got.raw)
	}
	signIns := NewSignIns(s, func(string, error) {})
	defer signIns.Close()
	page, err := signIns.Start(t.Context(), server.ID)
	if err != nil {
		t.Fatal(err)
	}
	if u, _ := url.Parse(page); u.Query().Get("scope") != "read write offline_access admin" {
		t.Fatalf("scope = %q", u.Query().Get("scope"))
	}
}

func TestAServerWithoutASignInSaysSo(t *testing.T) {
	plain := httptest.NewServer(http.NotFoundHandler())
	defer plain.Close()
	s := testStore(t)
	server := share(t, s, "Plain", core.MCPServer{URL: plain.URL})
	if err := signInTo(t, s, server.ID); !errors.Is(err, errNoSignIn) {
		t.Fatalf("err = %v", err)
	}
}

func TestReadChallenge(t *testing.T) {
	h := http.Header{"Www-Authenticate": {`Basic realm="a, b"`, `Bearer error="invalid_token", resource_metadata="https://a.example/x?y=1",scope="a b"`}}
	if got := readChallenge(h); got != (challenge{"https://a.example/x?y=1", "a b", "invalid_token"}) {
		t.Fatalf("got %+v", got)
	}
}

func TestALockIsWaitedForOnlySoLong(t *testing.T) {
	s := testStore(t)
	held, let := make(chan struct{}), make(chan struct{})
	go func() {
		_ = s.locked(context.Background(), s.serversPath(), func() error { close(held); <-let; return nil })
	}()
	<-held
	ctx, cancel := context.WithTimeout(t.Context(), 100*1e6)
	defer cancel()
	if err := s.locked(ctx, s.serversPath(), func() error { return nil }); !errors.Is(err, errBusy) {
		t.Fatalf("err = %v", err)
	}
	close(let)
	if err := s.locked(t.Context(), s.serversPath(), func() error { return nil }); err != nil {
		t.Fatal(err)
	}
}
