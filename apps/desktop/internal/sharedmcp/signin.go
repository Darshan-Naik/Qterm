package sharedmcp

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// signInFor is how long the user has to agree in the browser.
const signInFor = 10 * time.Minute

var errNoSignInGoing = errors.New("No sign-in is waiting for that address. Start it again.")

// SignIns are the sign-ins under way, one a server at most.
type SignIns struct {
	store *Store
	hc    *http.Client
	// done hears how each ended: nil once the user is signed in.
	done func(id string, err error)

	mu      sync.Mutex
	waiting map[string]*signIn
}

type signIn struct {
	server   Server
	plan     signInPlan
	client   client
	state    string
	verifier string
	redirect string
	web      *http.Server
	timer    *time.Timer
}

func NewSignIns(store *Store, done func(id string, err error)) *SignIns {
	return &SignIns{store: store, hc: newHTTPClient(), done: done, waiting: map[string]*signIn{}}
}

// Start begins a sign-in and returns the page the user agrees on. One already
// under way for the server is dropped.
func (s *SignIns) Start(ctx context.Context, id string) (string, error) {
	server, err := s.store.Get(id)
	if err != nil {
		return "", err
	}
	page, err := s.start(ctx, server)
	if err != nil && !errors.Is(err, errNoSignIn) {
		err = Said(err, server.Config)
	}
	return page, err
}

func (s *SignIns) start(ctx context.Context, server Server) (string, error) {
	id := server.ID
	if !server.Config.Remote() {
		return "", errors.New("A server that runs here has no sign-in.")
	}
	s.Cancel(id)
	address, err := url.Parse(server.Config.URL)
	if err != nil {
		return "", err
	}
	said, err := knock(ctx, s.hc, server)
	if err != nil {
		return "", err
	}
	plan, err := planSignIn(ctx, s.hc, server.Config.URL, said)
	if err != nil {
		return "", err
	}
	if before, err := s.store.auth(server); err == nil && before.Wanted != "" {
		plan.scope = joinScopes(before.Scope, before.Wanted, plan.scope)
	}

	// Only this computer can reach it, and only whoever knows the state is heard.
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	in := &signIn{
		server: server, plan: plan, state: randomText(), verifier: randomText(),
		redirect: fmt.Sprintf("http://%s/callback", listener.Addr()),
	}
	if server.Config.ClientID != "" {
		in.client, err = ownClient(server, plan)
	} else {
		in.client, err = register(ctx, s.hc, plan, in.redirect, address)
	}
	if err != nil {
		listener.Close()
		return "", err
	}

	page, err := url.Parse(plan.AuthorizeEndpoint)
	if err != nil {
		listener.Close()
		return "", err
	}
	hash := sha256.Sum256([]byte(in.verifier))
	q := page.Query()
	for key, value := range map[string]string{
		"response_type": "code", "client_id": in.client.ClientID, "redirect_uri": in.redirect, "state": in.state,
		"code_challenge": base64.RawURLEncoding.EncodeToString(hash[:]), "code_challenge_method": "S256",
		"resource": plan.resource, "scope": plan.scope,
	} {
		if value != "" {
			q.Set(key, value)
		}
	}
	page.RawQuery = q.Encode()

	in.web = &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/callback" || r.Method != http.MethodGet {
			http.NotFound(w, r)
			return
		}
		err := s.answered(context.WithoutCancel(r.Context()), in, r.URL.Query())
		if errors.Is(err, errNoSignInGoing) {
			tell(w, http.StatusBadRequest, "This sign-in isn’t the one Qterm is waiting for.")
			return
		}
		if err != nil {
			tell(w, http.StatusOK, "The sign-in to "+server.Name+" didn’t work. Qterm says why.")
			return
		}
		tell(w, http.StatusOK, "You are signed in to "+server.Name+". You can close this page.")
	})}
	s.mu.Lock()
	s.stop(s.waiting[id]) // one started at the same moment
	s.waiting[id] = in
	in.timer = time.AfterFunc(signInFor, func() {
		if s.claim(in) {
			s.done(id, errors.New("The sign-in wasn’t finished in time."))
		}
	})
	s.mu.Unlock()
	go func() { _ = in.web.Serve(listener) }()
	return page.String(), nil
}

// Finish ends a sign-in with the address the browser ended on, for a browser
// that can't reach this computer.
func (s *SignIns) Finish(ctx context.Context, id, address string) error {
	u, err := url.Parse(strings.TrimSpace(address))
	if err != nil || !u.Query().Has("state") {
		return errors.New("That isn’t the address the browser ended on. Copy all of it, from the address bar.")
	}
	s.mu.Lock()
	in := s.waiting[id]
	s.mu.Unlock()
	if in == nil {
		return errNoSignInGoing
	}
	return s.answered(ctx, in, u.Query())
}

// Cancel drops a server's sign-in, if one is under way.
func (s *SignIns) Cancel(id string) {
	s.mu.Lock()
	in := s.waiting[id]
	s.mu.Unlock()
	if in != nil {
		s.claim(in)
	}
}

// Close drops all of them.
func (s *SignIns) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, in := range s.waiting {
		s.stop(in)
		delete(s.waiting, id)
	}
}

// claim takes a sign-in off the list: whoever gets true is the only one to end it.
func (s *SignIns) claim(in *signIn) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.waiting[in.server.ID] != in {
		return false
	}
	delete(s.waiting, in.server.ID)
	s.stop(in)
	return true
}

func (s *SignIns) stop(in *signIn) {
	if in == nil {
		return
	}
	in.timer.Stop()
	// Not Close: the page that came back is still being answered.
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), oauthWithin+5*time.Second)
		defer cancel()
		if in.web.Shutdown(ctx) != nil {
			_ = in.web.Close()
		}
	}()
}

// answered is the browser back from the sign-in, with what it was sent back with.
func (s *SignIns) answered(ctx context.Context, in *signIn, q url.Values) error {
	if subtle.ConstantTimeCompare([]byte(q.Get("state")), []byte(in.state)) != 1 || !s.claim(in) {
		return errNoSignInGoing
	}
	err := s.finish(ctx, in, q)
	if err != nil {
		err = Said(err, in.server.Config)
	}
	s.done(in.server.ID, err)
	return err
}

func (s *SignIns) finish(ctx context.Context, in *signIn, q url.Values) error {
	// Before anything else it says is believed (RFC 9207).
	if iss := q.Get("iss"); iss != in.plan.Issuer && (iss != "" || in.plan.SaysIssuer) {
		return errors.New("The answer came from another sign-in than the one asked.")
	}
	if problem := q.Get("error"); problem != "" {
		if problem == "access_denied" {
			return errors.New("The sign-in was declined.")
		}
		said := problem
		if more := q.Get("error_description"); more != "" {
			said = more
		}
		return fmt.Errorf("The sign-in didn’t work: %s", clip(said, 200))
	}
	code := q.Get("code")
	if code == "" {
		return errors.New("The sign-in came back without an answer.")
	}
	got, err := askForToken(ctx, s.hc, in.server, in.plan.TokenEndpoint, in.client, url.Values{
		"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {in.redirect},
		"code_verifier": {in.verifier}, "resource": {in.plan.resource},
	})
	if err != nil {
		return fmt.Errorf("The sign-in didn’t work. %w", err)
	}
	a := auth{
		For: in.server.Config.URL, Resource: in.plan.resource, Issuer: in.plan.Issuer,
		TokenEndpoint: in.plan.TokenEndpoint, client: in.client, Scope: in.plan.scope,
	}
	a.take(got)
	return s.store.signedIn(ctx, in.server, a)
}

// signedIn keeps a new sign-in, if the server is still the one it was for.
func (s *Store) signedIn(ctx context.Context, was Server, a auth) error {
	if err := s.edit(was.ID, func(server *Server) {
		if server.Config.URL != was.Config.URL {
			return
		}
		server.OAuth = true
		if server.Config.ClientID != "" && server.Config.ClientID == a.ClientID {
			server.ClientIssuer = a.Issuer
		}
	}); err != nil {
		return err
	}
	return s.locked(ctx, s.authPath(was.ID), func() error {
		now, err := s.Get(was.ID)
		if err != nil {
			return err
		}
		if now.Config.URL != was.Config.URL {
			return errors.New("The server’s address was changed during the sign-in. Start it again.")
		}
		return writeJSON(s.authPath(was.ID), a)
	})
}

// knock calls the server as someone nobody knows, for what it says of signing
// in. It may say nothing.
func knock(ctx context.Context, hc *http.Client, server Server) (challenge, error) {
	ctx, cancel := context.WithTimeout(ctx, oauthWithin)
	defer cancel()
	method, body := http.MethodPost, string(helloFor("1", legacyVersion))
	if server.Config.Type == "sse" {
		method, body = http.MethodGet, ""
	}
	req, err := http.NewRequestWithContext(ctx, method, server.Config.URL, strings.NewReader(body))
	if err != nil {
		return challenge{}, plainly(err)
	}
	req.Header.Set("Accept", "application/json, text/event-stream")
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := staying(hc).Do(req)
	if err != nil {
		return challenge{}, plainly(err)
	}
	defer res.Body.Close()
	return readChallenge(res.Header), nil
}

func randomText() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b) // never fails
	return base64.RawURLEncoding.EncodeToString(b)
}

// tell is the page the user is left on in the browser.
func tell(w http.ResponseWriter, status int, text string) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><title>Qterm</title>`+
		`<style>body{font:15px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:90vh;margin:0;color-scheme:light dark}</style>`+
		`<p>%s</p>`, html.EscapeString(text))
}
