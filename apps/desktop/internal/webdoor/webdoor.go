// Package webdoor shows the app's page in a browser on the same computer, and
// joins it to the engine. Whoever is let in can do all the user can, so: it
// answers this computer alone, and only pages of its own; and getting in takes
// a key the app makes for one opening, which every other program here lacks.
//
// A second door, for the user's other devices, is the same with rules of its
// own (Outside, outside.go).
package webdoor

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

const (
	// Port is asked for first, so that a page left open finds the app again.
	Port = 19540
	// keyFor is how long an opening has to become a page.
	keyFor = 2 * time.Minute
	// sayWithin is how long a link has to say who it is.
	sayWithin = 10 * time.Second
	maxTokens = 32
)

// Page is the one a browser gets, which starts with its link to the engine and
// not to a window (frontend/src/browser.ts).
const Page = "browser.html"

// Server is the door. The zero value of everything but the fields is ready.
type Server struct {
	// Pages are the built page and its files.
	Pages fs.FS
	// Serve talks to a page until it goes.
	Serve func(io.ReadWriteCloser)

	mu     sync.Mutex
	ln     net.Listener
	srv    *http.Server
	out    *Outside                   // for the user's other devices, not a browser here
	keys   map[[32]byte]time.Time     // openings not used yet
	tokens [][32]byte                 // pages let in, the latest last
	links  map[*websocket.Conn]string // the device each is on, "" for this computer
	// Tries that came to nothing, of a key and of a token.
	badKeys, badTokens tries
}

// Open gives an address that lets one page in, listening first if need be.
func (s *Server) Open() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln == nil {
		ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", Port))
		if err != nil {
			if ln, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
				return "", err
			}
		}
		_, port, _ := net.SplitHostPort(ln.Addr().String())
		hosts := map[string]string{}
		for _, name := range []string{"127.0.0.1:" + port, "localhost:" + port} {
			hosts[name] = "http://" + name
		}
		if err := s.listenLocked(ln, s.handler(hosts, nil)); err != nil {
			return "", err
		}
	}
	// After the "#": it is never sent, or kept in anyone's log.
	return "http://" + s.ln.Addr().String() + "/#key=" + s.keyLocked(), nil
}

// listenLocked starts answering on ln, which it closes when it can't.
func (s *Server) listenLocked(ln net.Listener, answer http.Handler) error {
	err := s.hasPage()
	if err != nil {
		_ = ln.Close()
		return err
	}
	s.ln = ln
	s.srv = &http.Server{Handler: answer, ReadHeaderTimeout: 10 * time.Second}
	go func(srv *http.Server) { _ = srv.Serve(ln) }(s.srv)
	return nil
}

func (s *Server) hasPage() error {
	if s.Pages == nil {
		return errors.New("This build of Qterm has no page to show.")
	}
	if _, err := fs.Stat(s.Pages, Page); err != nil {
		return errors.New("The page isn't built yet. Run pnpm build:desktop first.")
	}
	return nil
}

func (s *Server) keyLocked() string {
	key := secret()
	if s.keys == nil {
		s.keys = map[[32]byte]time.Time{}
	}
	s.keys[sha256.Sum256([]byte(key))] = time.Now().Add(keyFor)
	return key
}

// On reports whether it is listening.
func (s *Server) On() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ln != nil
}

// Close shuts the door and lets every page go. None gets back in with what it
// has, but for a device's, once its door is open again.
func (s *Server) Close() {
	s.mu.Lock()
	srv, links := s.srv, s.links
	s.ln, s.srv, s.out, s.keys, s.tokens, s.links = nil, nil, nil, nil, nil, nil
	s.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
	for c := range links {
		// Not a goodbye, which a page could take its time over.
		_ = c.CloseNow()
	}
}

func secret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// takeKey uses up an opening's key.
func (s *Server) takeKey(key string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	for k, until := range s.keys {
		if now.After(until) {
			delete(s.keys, k)
		}
	}
	sum := sha256.Sum256([]byte(key))
	_, ok := s.keys[sum]
	delete(s.keys, sum)
	if !ok {
		s.badKeys.add(now)
	}
	return ok
}

// trade turns an opening's key into what its page gets in with from then on.
func (s *Server) trade(key string) (string, bool) {
	if !s.takeKey(key) {
		return "", false
	}
	token := secret()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tokens = append(s.tokens, sha256.Sum256([]byte(token)))
	if len(s.tokens) > maxTokens {
		s.tokens = s.tokens[len(s.tokens)-maxTokens:]
	}
	return token, true
}

func (s *Server) knows(token string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.whoLocked(token)
	return ok
}

// whoLocked finds who a token is, by the device it was given to.
func (s *Server) whoLocked(token string) (device string, ok bool) {
	sum := sha256.Sum256([]byte(token))
	if s.out != nil {
		return s.out.Devices.find(sum)
	}
	for _, t := range s.tokens {
		// Of a hash: how long it takes says nothing of the token.
		if t == sum {
			return "", true
		}
	}
	return "", false
}

// handler answers at hosts, each with the address its own pages are at. What
// comes to a door for other devices passes its rules too.
func (s *Server) handler(hosts map[string]string, out *Outside) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /engine/login", s.login)
	mux.HandleFunc("GET /engine/link", s.link)
	mux.HandleFunc("GET /", s.page)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Another name for this address is some site's, pointed here.
		own, ok := hosts[r.Host]
		if !ok {
			http.Error(w, "not here", http.StatusForbidden)
			return
		}
		if out != nil && !out.admits(r) {
			http.Error(w, "Only a device signed in to Tailscale as the owner of this Qterm can open it.", http.StatusForbidden)
			return
		}
		// A page elsewhere may ask, but its browser says where it is from.
		if strings.HasPrefix(r.URL.Path, "/engine/") && r.Header.Get("Origin") != own {
			http.Error(w, "not from there", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		if out != nil {
			h.Set("Content-Security-Policy", out.policy)
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				// Their names change with what is in them, and a phone starts over often.
				h.Set("Cache-Control", "public, max-age=31536000, immutable")
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var ask struct {
		Key string `json:"key"`
		// Had is what the page got in with until now, if it did.
		Had string `json:"had"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&ask) != nil {
		http.Error(w, "unreadable", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	out, tooMany := s.out, s.badKeys.tooMany(time.Now())
	s.mu.Unlock()
	if tooMany {
		http.Error(w, "too many tries", http.StatusTooManyRequests)
		return
	}
	token, ok := "", false
	if out == nil {
		token, ok = s.trade(ask.Key)
	} else if s.takeKey(ask.Key) {
		var err error
		if token, err = out.Devices.add(deviceName(r.UserAgent()), ask.Had); err != nil {
			http.Error(w, "couldn't be kept", http.StatusInternalServerError)
			return
		}
		ok = true
		out.changed()
	}
	if !ok {
		http.Error(w, "used or out of date", http.StatusUnauthorized)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(map[string]string{"token": token})
}

func (s *Server) link(w http.ResponseWriter, r *http.Request) {
	// Where it is from was checked above.
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	defer c.CloseNow()
	ctx, cancel := context.WithTimeout(r.Context(), sayWithin)
	_, token, err := c.Read(ctx)
	cancel()
	if err != nil {
		_ = c.Close(websocket.StatusPolicyViolation, "sign in")
		return
	}
	out, device, code := s.join(c, string(token))
	if code != 0 {
		_ = c.Close(code, "sign in")
		return
	}
	defer func() {
		s.mu.Lock()
		delete(s.links, c)
		s.mu.Unlock()
		if out != nil {
			out.Devices.seen(device, true)
			out.changed()
		}
	}()
	if out != nil {
		out.Devices.seen(device, true)
		out.changed()
		go stillThere(r.Context(), c, func() { out.Devices.seen(device, false) })
	}
	// Pictures go along with what is said.
	c.SetReadLimit(64 << 20)
	s.Serve(websocket.NetConn(context.Background(), c, websocket.MessageBinary))
}

// join lets a page in by its token: known and on the list in one step, so that
// one removed meanwhile is either not known or let go. Otherwise it gives what
// to close with.
func (s *Server) join(c *websocket.Conn, token string) (*Outside, string, websocket.StatusCode) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	if s.ln == nil || s.badTokens.tooMany(now) {
		return nil, "", websocket.StatusTryAgainLater
	}
	device, ok := s.whoLocked(token)
	if !ok {
		s.badTokens.add(now)
		return nil, "", websocket.StatusPolicyViolation
	}
	if s.links == nil {
		s.links = map[*websocket.Conn]string{}
	}
	s.links[c] = device
	return s.out, device, 0
}

func (s *Server) page(w http.ResponseWriter, r *http.Request) {
	if name := path.Clean(r.URL.Path); name == "/" || name == "/index.html" {
		raw, err := fs.ReadFile(s.Pages, Page)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(raw)
		return
	}
	http.FileServerFS(s.Pages).ServeHTTP(w, r)
}
