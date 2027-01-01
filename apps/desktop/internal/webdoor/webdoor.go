// Package webdoor shows the app's page in a browser on the same computer, and
// joins it to the engine. Whoever is let in can do all the user can, so: it
// answers this computer alone, and only pages of its own; and getting in takes
// a key the app makes for one opening, which every other program here lacks.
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
	keys   map[[32]byte]time.Time // openings not used yet
	tokens [][32]byte             // pages let in, the latest last
	links  map[net.Conn]struct{}
}

// Open gives an address that lets one page in, listening first if need be.
func (s *Server) Open() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.Pages == nil {
		return "", errors.New("This build of Qterm has no page to show.")
	}
	if _, err := fs.Stat(s.Pages, Page); err != nil {
		return "", errors.New("The page isn't built yet. Run pnpm build:desktop first.")
	}
	if s.ln == nil {
		ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", Port))
		if err != nil {
			if ln, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
				return "", err
			}
		}
		s.ln = ln
		s.srv = &http.Server{Handler: s.handler(ln.Addr().String()), ReadHeaderTimeout: 10 * time.Second}
		go func(srv *http.Server) { _ = srv.Serve(ln) }(s.srv)
	}
	key := secret()
	if s.keys == nil {
		s.keys = map[[32]byte]time.Time{}
	}
	s.keys[sha256.Sum256([]byte(key))] = time.Now().Add(keyFor)
	// After the "#": it is never sent, or kept in anyone's log.
	return "http://" + s.ln.Addr().String() + "/#key=" + key, nil
}

// On reports whether it is listening.
func (s *Server) On() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ln != nil
}

// Close shuts the door and lets every page go. None gets back in with what it has.
func (s *Server) Close() {
	s.mu.Lock()
	srv, links := s.srv, s.links
	s.ln, s.srv, s.keys, s.tokens, s.links = nil, nil, nil, nil, nil
	s.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
	for c := range links {
		_ = c.Close()
	}
}

func secret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// trade turns an opening's key into what its page gets in with from then on.
func (s *Server) trade(key string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	for k, until := range s.keys {
		if now.After(until) {
			delete(s.keys, k)
		}
	}
	sum := sha256.Sum256([]byte(key))
	if _, ok := s.keys[sum]; !ok {
		return "", false
	}
	delete(s.keys, sum)
	token := secret()
	s.tokens = append(s.tokens, sha256.Sum256([]byte(token)))
	if len(s.tokens) > maxTokens {
		s.tokens = s.tokens[len(s.tokens)-maxTokens:]
	}
	return token, true
}

func (s *Server) knows(token string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	sum := sha256.Sum256([]byte(token))
	for _, t := range s.tokens {
		// Of a hash: how long it takes says nothing of the token.
		if t == sum {
			return true
		}
	}
	return false
}

func (s *Server) handler(addr string) http.Handler {
	_, port, _ := net.SplitHostPort(addr)
	hosts := map[string]bool{"127.0.0.1:" + port: true, "localhost:" + port: true}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /engine/login", s.login)
	mux.HandleFunc("GET /engine/link", s.link)
	mux.HandleFunc("GET /", s.page)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Another name for this address is some site's, pointed here.
		if !hosts[r.Host] {
			http.Error(w, "not here", http.StatusForbidden)
			return
		}
		// A page elsewhere may ask, but its browser says where it is from.
		if strings.HasPrefix(r.URL.Path, "/engine/") && r.Header.Get("Origin") != "http://"+r.Host {
			http.Error(w, "not from there", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		mux.ServeHTTP(w, r)
	})
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var ask struct {
		Key string `json:"key"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&ask) != nil {
		http.Error(w, "unreadable", http.StatusBadRequest)
		return
	}
	token, ok := s.trade(ask.Key)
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
	if err != nil || !s.knows(string(token)) {
		_ = c.Close(websocket.StatusPolicyViolation, "sign in")
		return
	}
	// Pictures go along with what is said.
	c.SetReadLimit(64 << 20)
	conn := websocket.NetConn(context.Background(), c, websocket.MessageBinary)
	s.mu.Lock()
	if s.ln == nil {
		s.mu.Unlock()
		return
	}
	if s.links == nil {
		s.links = map[net.Conn]struct{}{}
	}
	s.links[conn] = struct{}{}
	s.mu.Unlock()
	s.Serve(conn)
	s.mu.Lock()
	delete(s.links, conn)
	s.mu.Unlock()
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
