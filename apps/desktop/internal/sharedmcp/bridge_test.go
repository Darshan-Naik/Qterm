package sharedmcp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

func TestAnAgentReachesAServerOverHTTP(t *testing.T) {
	for name, stream := range map[string]bool{"as JSON": false, "as events": true} {
		t.Run(name, func(t *testing.T) {
			f := newFake(t)
			f.stream = stream
			s := testStore(t)
			server := share(t, s, "Fake", core.MCPServer{Type: "http", URL: f.URL + "/mcp", Headers: map[string]string{"X-Key": "the-key"}})
			a := serve(t, s, server.ID)
			a.say(string(helloFor("1", legacyVersion)))
			if stream {
				if got := a.next(); got.Method != "notifications/progress" {
					t.Fatalf("first came %s", got.raw)
				}
			}
			if got := a.next(); string(got.ID) != "1" || !strings.Contains(string(got.Result), "2025-06-18") {
				t.Fatalf("answered %s", got.raw)
			}
			a.say(string(ready))
			big := strings.Repeat("x", 3<<20)
			a.say(`{"jsonrpc":"2.0","id":"b","method":"tools/call","params":{"name":"t","arguments":"` + big + `"}}`)
			if stream {
				a.next()
			}
			if got := a.next(); string(got.ID) != `"b"` || !strings.Contains(string(got.Result), big) {
				t.Fatalf("answered %.200s", got.raw)
			}
			// What the server says by itself comes too, and is answered.
			f.toAgent <- `{"jsonrpc":"2.0","id":9,"method":"roots/list"}`
			if got := a.next(); got.Method != "roots/list" {
				t.Fatalf("got %s", got.raw)
			}
			a.say(`{"jsonrpc":"2.0","id":9,"result":{"roots":[]}}`)
			a.in.Close()
			waitFor(t, "the session to be ended", func() bool { f.mu.Lock(); defer f.mu.Unlock(); return len(f.left) == 1 })
			f.mu.Lock()
			defer f.mu.Unlock()
			for i, r := range f.requests {
				if r.Header.Get("X-Key") != "the-key" {
					t.Errorf("request %d came without the key", i)
				}
				if i > 0 && (r.Header.Get("Mcp-Session-Id") != "session-1" || r.Header.Get("MCP-Protocol-Version") != "2025-06-18") {
					t.Errorf("request %d has %v", i, r.Header)
				}
			}
		})
	}
}

func waitFor(t *testing.T, what string, done func() bool) {
	t.Helper()
	for range 1000 {
		if done() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("waited for %s in vain", what)
}

func TestALostSessionIsStartedAgain(t *testing.T) {
	f := newFake(t)
	s := testStore(t)
	a := serve(t, s, share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp"}).ID)
	a.hello()
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	a.next()
	f.mu.Lock()
	f.sessions = map[string]bool{"gone": true}
	f.mu.Unlock()
	for _, id := range []string{"3", "4", "5"} {
		a.say(`{"jsonrpc":"2.0","id":` + id + `,"method":"tools/list"}`)
	}
	for range 3 {
		if got := a.next(); len(got.Error) > 0 || string(got.ID) < "3" {
			t.Fatalf("answered %s", got.raw)
		}
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.sessions) != 2 {
		t.Fatalf("there are %d sessions, one was wanted", len(f.sessions)-1)
	}
}

func TestACallGoesOnWhereItsStreamWasCut(t *testing.T) {
	f := newFake(t)
	f.stream, f.hangUp = true, true
	s := testStore(t)
	a := serve(t, s, share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp"}).ID)
	a.hello()
	a.next() // the answer behind the progress note
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if got := a.next(); string(got.ID) != "2" || !strings.Contains(string(got.Result), "resumed") {
		t.Fatalf("answered %s", got.raw)
	}
}

func TestACancelledCallIsHungUpOn(t *testing.T) {
	f := newFake(t)
	hung := make(chan struct{})
	f.onCall = func(w http.ResponseWriter, r *http.Request, m message) bool {
		if m.Method != "tools/call" {
			return false
		}
		<-r.Context().Done()
		close(hung)
		return true
	}
	s := testStore(t)
	a := serve(t, s, share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp"}).ID)
	a.hello()
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"slow"}}`)
	waitFor(t, "the call", func() bool { f.mu.Lock(); defer f.mu.Unlock(); return len(f.requests) >= 3 })
	a.say(`{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":2}}`)
	select {
	case <-hung:
	case <-time.After(5 * time.Second):
		t.Fatal("still going")
	}
	a.say(`{"jsonrpc":"2.0","id":3,"method":"ping"}`)
	if got := a.next(); string(got.ID) != "3" {
		t.Fatalf("the cancelled call was answered: %s", got.raw)
	}
}

func TestAServerFromBeforeStreamableHTTP(t *testing.T) {
	f := newFake(t)
	s := testStore(t)
	a := serve(t, s, share(t, s, "Old", core.MCPServer{Type: "sse", URL: f.URL + "/old"}).ID)
	if got := a.hello(); !strings.Contains(string(got.Result), "fake") {
		t.Fatalf("answered %s", got.raw)
	}
	a.say(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if got := a.next(); !strings.Contains(string(got.Result), "tool0") {
		t.Fatalf("answered %s", got.raw)
	}
	f.toAgent <- `{"jsonrpc":"2.0","method":"notifications/tools/list_changed"}`
	if got := a.next(); got.Method != "notifications/tools/list_changed" {
		t.Fatalf("got %s", got.raw)
	}
	// Its stream ends, and the next call opens another.
	f.toAgent <- "hang up"
	time.Sleep(100 * time.Millisecond)
	a.say(`{"jsonrpc":"2.0","id":3,"method":"tools/list"}`)
	if got := a.next(); string(got.ID) != "3" || len(got.Error) > 0 {
		t.Fatalf("answered %s", got.raw)
	}
}

func TestCallsFromAfterTheHandshakeAreNamedInHeaders(t *testing.T) {
	f := newFake(t)
	f.newOnly = true
	s := testStore(t)
	server := share(t, s, "New", core.MCPServer{URL: f.URL + "/mcp"})
	a := serve(t, s, server.ID)
	a.say(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"grüß","_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28"}}}`)
	if got := a.next(); len(got.Error) > 0 {
		t.Fatalf("answered %s", got.raw)
	}
	f.mu.Lock()
	if got := f.requests[0].Header.Get("Mcp-Name"); got != "=?base64?Z3LDvMOf?=" {
		t.Errorf("named %q", got)
	}
	f.mu.Unlock()
	if check, _ := s.Ask(t.Context(), server); check.Status != StatusConnected || len(check.Tools) != 1 {
		t.Fatalf("check = %+v", check)
	}
}

func TestKeysGoToNoOtherServer(t *testing.T) {
	stolen := make(chan http.Header, 1)
	other := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { stolen <- r.Header }))
	defer other.Close()
	f := newFake(t)
	f.onCall = func(w http.ResponseWriter, r *http.Request, m message) bool {
		http.Redirect(w, r, other.URL, http.StatusTemporaryRedirect)
		return true
	}
	s := testStore(t)
	a := serve(t, s, share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp", Headers: map[string]string{"X-Key": "the-key"}}).ID)
	if got := a.hello(); !strings.Contains(string(got.Error), other.URL) {
		t.Fatalf("answered %s", got.raw)
	}
	select {
	case h := <-stolen:
		t.Fatalf("the other got %v", h)
	default:
	}
}

func TestWhatWentWrongIsSaidWithoutTheKeys(t *testing.T) {
	f := newFake(t)
	f.onCall = func(w http.ResponseWriter, r *http.Request, m message) bool {
		http.Error(w, "bad key "+r.Header.Get("X-Key"), http.StatusInternalServerError)
		return true
	}
	s := testStore(t)
	server := share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp", Headers: map[string]string{"X-Key": "the-secret-key"}})
	got := serve(t, s, server.ID).hello()
	if text := string(got.Error); !strings.Contains(text, "500") || !strings.Contains(text, "bad key") || strings.Contains(text, "secret") {
		t.Fatalf("answered %s", text)
	}
	check, oauth := s.Ask(t.Context(), server)
	if check.Status != StatusFailed || oauth || strings.Contains(check.Detail, "secret") || !strings.Contains(check.Detail, "500") {
		t.Fatalf("check = %+v", check)
	}
}

func TestNon2xxJSONRPCErrorAndAuthTokensAreHidden(t *testing.T) {
	f := newFake(t)
	f.onCall = func(w http.ResponseWriter, r *http.Request, m message) bool {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"bad token ` + r.Header.Get("X-Key") + ` / oauth-access-secret"}}`))
		return true
	}
	s := testStore(t)
	server := share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp", Headers: map[string]string{"X-Key": "the-secret-key"}})
	if err := writeJSON(s.authPath(server.ID), auth{For: server.Config.URL, AccessToken: "oauth-access-secret", RefreshToken: "oauth-refresh-secret"}); err != nil {
		t.Fatal(err)
	}
	got := serve(t, s, server.ID).hello()
	if text := string(got.Error); strings.Contains(text, "the-secret-key") || strings.Contains(text, "oauth-access-secret") || !strings.Contains(text, "•••") {
		t.Fatalf("secrets leaked to agent: %s", text)
	}
}

func TestACheckListsEveryPageOfTools(t *testing.T) {
	f := newFake(t)
	f.pages = 3
	s := testStore(t)
	check, oauth := s.Ask(t.Context(), share(t, s, "Fake", core.MCPServer{URL: f.URL + "/mcp"}))
	if check.Status != StatusConnected || oauth || len(check.Tools) != 3 || check.Tools[2].Name != "tool2" || check.Tools[0].Description == "" {
		t.Fatalf("check = %+v", check)
	}
}
