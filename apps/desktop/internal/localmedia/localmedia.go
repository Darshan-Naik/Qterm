// Package localmedia lets the app's own pages show pictures, video and sound
// from disk. A file is served only once the app has asked for it by path, at
// an address nothing else can guess, and only if it is one of those kinds.
//
// It is served over loopback rather than handed across the bridge so a long
// video starts at once and can be scrubbed: byte ranges, sent as fast as the
// player takes them.
package localmedia

import (
	"crypto/rand"
	"encoding/hex"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Kinds of file a page can show.
const (
	Image = "image"
	Video = "video"
	Audio = "audio"
)

type mediaType struct{ kind, mime string }

var types = map[string]mediaType{
	".png":  {Image, "image/png"},
	".jpg":  {Image, "image/jpeg"},
	".jpeg": {Image, "image/jpeg"},
	".gif":  {Image, "image/gif"},
	".webp": {Image, "image/webp"},
	".avif": {Image, "image/avif"},
	".bmp":  {Image, "image/bmp"},
	".ico":  {Image, "image/x-icon"},
	".svg":  {Image, "image/svg+xml"},
	".mp4":  {Video, "video/mp4"},
	".m4v":  {Video, "video/mp4"},
	".mov":  {Video, "video/quicktime"},
	".webm": {Video, "video/webm"},
	".ogv":  {Video, "video/ogg"},
	".mp3":  {Audio, "audio/mpeg"},
	".wav":  {Audio, "audio/wav"},
	".ogg":  {Audio, "audio/ogg"},
	".oga":  {Audio, "audio/ogg"},
	".opus": {Audio, "audio/ogg"},
	".m4a":  {Audio, "audio/mp4"},
	".aac":  {Audio, "audio/aac"},
	".flac": {Audio, "audio/flac"},
}

// KindOf is what kind of media a file is by its name, "" for anything else.
func KindOf(path string) string { return types[strings.ToLower(filepath.Ext(path))].kind }

// maxGrants bounds how many files can be asked for at once; past it the
// oldest are let go.
const maxGrants = 4000

// File is a file a page may show.
type File struct {
	Path string `json:"path"`
	Kind string `json:"kind"` // image | video | audio
	URL  string `json:"url"`
}

// Server serves granted files. The zero value is ready; it listens from the
// first grant on.
type Server struct {
	mu      sync.Mutex
	ln      net.Listener
	srv     *http.Server
	host    string
	byToken map[string]string
	byPath  map[string]string
	order   []string // tokens, oldest first
}

// Grant makes a file on disk showable and returns where. False when it isn't
// a picture, video or sound, or isn't there. The address changes with the
// file, so one written again under the same name is read again.
func (s *Server) Grant(path string) (File, bool) {
	kind := KindOf(path)
	real, st, ok := regularFile(path)
	// What a link points at has to be media too: its name says nothing.
	if kind == "" || !ok || KindOf(real) == "" {
		return File{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln == nil && !s.listenLocked() {
		return File{}, false
	}
	token := s.byPath[real]
	if token == "" {
		raw := make([]byte, 16)
		if _, err := rand.Read(raw); err != nil {
			return File{}, false
		}
		token = hex.EncodeToString(raw)
		s.byPath[real], s.byToken[token] = token, real
		s.order = append(s.order, token)
		if len(s.order) > maxGrants {
			oldest := s.order[0]
			s.order = s.order[1:]
			delete(s.byPath, s.byToken[oldest])
			delete(s.byToken, oldest)
		}
	}
	url := "http://" + s.host + "/" + token + strings.ToLower(filepath.Ext(real)) +
		"?v=" + strconv.FormatInt(st.ModTime().UnixMilli(), 36)
	return File{Path: path, Kind: kind, URL: url}, true
}

func regularFile(path string) (string, os.FileInfo, bool) {
	if !filepath.IsAbs(path) {
		return "", nil, false
	}
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		return "", nil, false
	}
	st, err := os.Stat(real)
	return real, st, err == nil && st.Mode().IsRegular()
}

func (s *Server) listenLocked() bool {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return false
	}
	s.ln, s.host = ln, ln.Addr().String()
	s.byToken, s.byPath = map[string]string{}, map[string]string{}
	s.srv = &http.Server{Handler: s, ReadHeaderTimeout: 10 * time.Second}
	go s.srv.Serve(ln) //nolint:errcheck // returns when closed
	return true
}

// Stop closes the server and forgets every grant.
func (s *Server) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.srv != nil {
		_ = s.srv.Close()
	}
	s.ln, s.srv, s.order = nil, nil, nil
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	token := strings.TrimPrefix(r.URL.Path, "/")
	token = strings.TrimSuffix(token, filepath.Ext(token))
	s.mu.Lock()
	path := s.byToken[token]
	host := s.host
	s.mu.Unlock()
	// A page elsewhere that got its own name to resolve here isn't ours.
	if path == "" || r.Host != host {
		http.NotFound(w, r)
		return
	}
	// Swapped for a link since it was granted: not the file that was asked for.
	if real, _, ok := regularFile(path); !ok || real != path {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", types[strings.ToLower(filepath.Ext(path))].mime)
	h.Set("X-Content-Type-Options", "nosniff")
	// The file can change under us at any time (an agent rewriting it).
	h.Set("Cache-Control", "no-store")
	// An SVG opened on its own could otherwise run what is in it.
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	http.ServeContent(w, r, "", st.ModTime(), f)
}
