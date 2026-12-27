package appext

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"qterm/internal/fsx"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	extTokenCookieName = "qterm_ext_token"
	maxExtHTMLBytes    = 16 * 1024 * 1024
)

// tokenPathPrefix serves /t/<token>/ext/{id}/...: the token rides in the
// path, so a stylesheet's relative url()s carry it to the fonts and images
// they name. The app's own origin is cross-site to this server, so the
// cookie can't be counted on there.
const tokenPathPrefix = "/t/"

// Server serves extension assets and the view SDK over localhost.
type Server struct {
	registry *Registry
	// catalogImage serves catalog screenshots under CatalogImagePrefix.
	catalogImage func(name string) ([]byte, string, bool)
	baseURL      string
	token        string
	ln           net.Listener
	mu           sync.Mutex
}

// AssetInfo is what the UI needs to load extension frames.
type AssetInfo struct {
	BaseURL string `json:"url"`
	Token   string `json:"token"`
}

// NewServer creates an unstarted asset server.
func NewServer(registry *Registry) *Server {
	tok := make([]byte, 16)
	_, _ = rand.Read(tok)
	return &Server{
		registry: registry,
		token:    hex.EncodeToString(tok),
	}
}

// Start listens on 127.0.0.1 and serves /__sdk.js and /ext/{id}/*.
func (s *Server) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln != nil {
		return nil
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	s.ln = ln
	s.baseURL = fmt.Sprintf("http://%s", ln.Addr().String())
	mux := http.NewServeMux()
	mux.HandleFunc(SDKPath, s.handleSDK)
	mux.HandleFunc("/ext/", s.handleExt)
	mux.HandleFunc(tokenPathPrefix, s.handleTokenPath)
	mux.HandleFunc(CatalogImagePrefix, s.handleCatalogImage)
	srv := &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go srv.Serve(ln) //nolint:errcheck
	return nil
}

// Stop closes the listener.
func (s *Server) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln != nil {
		_ = s.ln.Close()
		s.ln = nil
	}
}

// Info returns BaseURL and Token.
func (s *Server) Info() AssetInfo {
	s.mu.Lock()
	defer s.mu.Unlock()
	return AssetInfo{BaseURL: s.baseURL, Token: s.token}
}

func tokenEqual(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func (s *Server) authorized(r *http.Request) bool {
	auth := r.Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") && tokenEqual(strings.TrimPrefix(auth, "Bearer "), s.token) {
		return true
	}
	if tokenEqual(r.URL.Query().Get("token"), s.token) {
		return true
	}
	if c, err := r.Cookie(extTokenCookieName); err == nil && tokenEqual(c.Value, s.token) {
		return true
	}
	return false
}

func (s *Server) serveSDK(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, viewSDKSource)
}

func (s *Server) cors(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Authorization")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
}

func (s *Server) handleSDK(w http.ResponseWriter, r *http.Request) {
	s.cors(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	s.serveSDK(w)
}

func (s *Server) handleExt(w http.ResponseWriter, r *http.Request) {
	s.cors(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if strings.HasSuffix(r.URL.Path, SDKPath) {
		s.serveSDK(w)
		return
	}
	if !s.authorized(r) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	if tokenEqual(r.URL.Query().Get("token"), s.token) {
		http.SetCookie(w, &http.Cookie{
			Name:     extTokenCookieName,
			Value:    s.token,
			Path:     "/",
			HttpOnly: true,
			SameSite: http.SameSiteLaxMode,
		})
	}
	s.serveExt(w, r, strings.TrimPrefix(r.URL.Path, "/ext/"))
}

// handleTokenPath serves /t/<token>/ext/{id}/... like /ext/{id}/... with the
// token taken from the path.
func (s *Server) handleTokenPath(w http.ResponseWriter, r *http.Request) {
	s.cors(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	tok, tail, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, tokenPathPrefix), "/")
	if !tokenEqual(tok, s.token) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	rest, ok := strings.CutPrefix(tail, "ext/")
	if !ok {
		http.NotFound(w, r)
		return
	}
	s.serveExt(w, r, rest)
}

// serveExt serves {id}/{file} from an active extension's folder; rest is the
// path after /ext/, and the caller has checked the token.
func (s *Server) serveExt(w http.ResponseWriter, r *http.Request, rest string) {
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) == 0 || parts[0] == "" {
		http.NotFound(w, r)
		return
	}
	id := parts[0]
	rel := ""
	if len(parts) == 2 {
		rel = parts[1]
	}
	ext := s.registry.Active(id)
	if ext == nil {
		http.NotFound(w, r)
		return
	}
	if rel == "" || rel == strings.TrimPrefix(SDKPath, "/") {
		s.serveSDK(w)
		return
	}
	clean, err := CleanFile(rel, "path")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	target := filepath.Join(ext.Dir, filepath.FromSlash(clean))
	if !fsx.IsInside(ext.Dir, target) {
		http.NotFound(w, r)
		return
	}
	abs, err := filepath.Abs(target)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	st, err := os.Stat(abs)
	if err != nil || !st.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	extLower := strings.ToLower(filepath.Ext(abs))
	ctype := mime.TypeByExtension(extLower)
	if ctype == "" {
		ctype = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ctype)
	w.Header().Set("Cache-Control", "no-store")
	// On every file, not only pages: a worker takes its policy from its
	// script's response. Read per request, so a grant or revoke holds from
	// the next load.
	origin := requestOrigin(r)
	s.mu.Lock()
	boundURL := s.baseURL
	s.mu.Unlock()
	if boundURL != "" && origin != "" && origin != boundURL {
		origin = boundURL
	}
	w.Header().Set("Content-Security-Policy", pagePolicy(origin, s.token, ext.ID, s.registry.HasGrant(ext.ID, "network")))
	if extLower == ".html" || extLower == ".htm" {
		if st.Size() > maxExtHTMLBytes {
			http.Error(w, "file too large", http.StatusRequestEntityTooLarge)
			return
		}
		raw, err := os.ReadFile(abs)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		scheme := "dark"
		if r.URL.Query().Get("scheme") == "light" {
			scheme = "light"
		}
		body := injectHTMLBootStyle(raw, scheme)
		http.ServeContent(w, r, st.Name(), st.ModTime(), bytes.NewReader(body))
		return
	}
	// An address with a revision changes when the extension is reloaded, so an
	// image (one icon can be in hundreds of rows) is read once per revision.
	if strings.HasPrefix(ctype, "image/") && r.URL.Query().Has("v") {
		w.Header().Set("Cache-Control", "private, max-age=86400")
	}
	http.ServeFile(w, r, abs)
}

func (s *Server) handleCatalogImage(w http.ResponseWriter, r *http.Request) {
	s.cors(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !s.authorized(r) || s.catalogImage == nil {
		http.NotFound(w, r)
		return
	}
	data, ctype, ok := s.catalogImage(strings.TrimPrefix(r.URL.Path, CatalogImagePrefix))
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", ctype)
	// Named by content sha, so it never changes.
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = w.Write(data)
}

var hostPattern = regexp.MustCompile(`^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+)(:[0-9]{1,5})?$`)

// requestOrigin is the origin the page was loaded from, or "" when the Host
// header isn't a plain host[:port].
func requestOrigin(r *http.Request) string {
	if !hostPattern.MatchString(r.Host) {
		return ""
	}
	return "http://" + r.Host
}

// pagePolicy is the Content-Security-Policy for an extension's pages: its own
// folder, the SDK, data: and blob:, and https:/wss: only with the network
// grant. Sources are scoped to /ext/{id}/ so a page can't read another
// extension's files from the same origin. That folder is served with the token
// in the path too, which is how a page's relative links reach it. Pages post to the app through
// postMessage, which no directive covers.
func pagePolicy(origin, token, id string, network bool) string {
	own := "'self'"
	if origin != "" {
		folder := "/ext/" + id + "/ "
		own = origin + folder + origin + tokenPathPrefix + token + folder + origin + SDKPath
	}
	web, remote := "", ""
	if network {
		web, remote = " https:", " https: wss:"
	}
	return strings.Join([]string{
		"default-src " + own + " data: blob:",
		"script-src " + own + " 'unsafe-inline' 'unsafe-eval' blob:" + web,
		"style-src " + own + " 'unsafe-inline'" + web,
		"img-src " + own + " data: blob:" + remote,
		"font-src " + own + " data:" + web,
		"media-src " + own + " data: blob:" + remote,
		"connect-src " + own + " data: blob:" + remote,
		"worker-src " + own + " blob:",
		"frame-src 'none'",
		"form-action 'none'",
		"base-uri 'none'",
	}, "; ")
}

func asciiLower(b []byte) []byte {
	out := make([]byte, len(b))
	for i, c := range b {
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		out[i] = c
	}
	return out
}

func injectHTMLBootStyle(html []byte, scheme string) []byte {
	if scheme != "light" {
		scheme = "dark"
	}
	tag := []byte(fmt.Sprintf(
		"<style data-qterm-boot>:where(html){color-scheme:%s}:where(html,body){margin:0;background:transparent}</style>",
		scheme,
	))
	lower := asciiLower(html)

	// Prefer inserting right after an opening <head...> tag (not <header>).
	for searchFrom := 0; searchFrom < len(lower); {
		idx := bytes.Index(lower[searchFrom:], []byte("<head"))
		if idx < 0 {
			break
		}
		pos := searchFrom + idx
		after := pos + len("<head")
		if after < len(lower) {
			next := lower[after]
			if next == '>' || next == ' ' || next == '\t' || next == '\n' || next == '\r' || next == '/' {
				if end := bytes.IndexByte(html[pos:], '>'); end >= 0 {
					insertAt := pos + end + 1
					return insertBytes(html, insertAt, tag)
				}
			}
		}
		searchFrom = after
	}

	// Otherwise insert right after <!doctype ...> to keep standards mode.
	if idx := bytes.Index(lower, []byte("<!doctype")); idx >= 0 {
		if end := bytes.IndexByte(html[idx:], '>'); end >= 0 {
			insertAt := idx + end + 1
			return insertBytes(html, insertAt, tag)
		}
	}

	return insertBytes(html, 0, tag)
}

func insertBytes(src []byte, at int, add []byte) []byte {
	out := make([]byte, 0, len(src)+len(add))
	out = append(out, src[:at]...)
	out = append(out, add...)
	out = append(out, src[at:]...)
	return out
}

// viewSDKSource is the in-page SDK: window.qterm + MessageMarker __qterm.
const viewSDKSource = `(function () {
  var w = window;
  if (w.qterm) return;
  var pending = new Map();
  var listeners = new Map();
  var contextListeners = new Set();
  var nextCall = 1;
  var resolveReady = function () {};
  var ready = new Promise(function (resolve) { resolveReady = resolve; });
  var marker = '` + MessageMarker + `';

  function post(message) {
    var payload = Object.assign({}, message);
    payload[marker] = true;
    window.parent.postMessage(payload, '*');
  }

  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var callId = nextCall++;
      pending.set(callId, { resolve: resolve, reject: reject });
      post({ type: 'call', callId: callId, method: method, params: params === undefined ? {} : params });
    });
  }

  function namespace(name) {
    return new Proxy({}, {
      get: function (_t, method) {
        return typeof method === 'string'
          ? function (params) { return call(name + '.' + method, params); }
          : undefined;
      }
    });
  }

  function on(name, handler) {
    var set = listeners.get(name) || new Set();
    set.add(handler);
    listeners.set(name, set);
    return function () { set.delete(handler); };
  }

  function emit(name, payload) {
    var set = listeners.get(name);
    if (!set) return;
    set.forEach(function (handler) {
      try { handler(payload); } catch (err) { console.error(err); }
    });
  }

  function applyTheme(theme) {
    if (!theme) return;
    var root = document.documentElement;
    Object.keys(theme.tokens || {}).forEach(function (name) {
      root.style.setProperty('--' + name, theme.tokens[name]);
    });
    root.style.colorScheme = theme.scheme || 'dark';
    root.dataset.theme = theme.id || '';
    api.theme = theme;
    emit('theme.changed', theme);
  }

  var base = document.createElement('style');
  base.textContent =
    ':where(*,*::before,*::after){box-sizing:border-box}' +
    ':where(html,body){margin:0;background:transparent;color:var(--foreground);color-scheme:inherit;' +
    'font-family:var(--font-sans,system-ui,sans-serif);font-size:13px;line-height:1.5}' +
    ':where(a){color:var(--primary)}' +
    ':where(button,input,select,textarea){font:inherit;color:inherit}';
  (document.head || document.documentElement).prepend(base);

  var lastHeight = 0;
  function resize(height) {
    var next = Math.ceil(height === undefined ? document.documentElement.scrollHeight : height);
    if (next === lastHeight) return;
    lastHeight = next;
    post({ type: 'resize', height: next });
  }

  var own = {
    context: {},
    theme: null,
    ready: ready,
    host: { call: call },
    events: { on: on },
    worker: {
      request: function (name, payload) { return call('worker.request', { name: name, payload: payload }); }
    },
    onContext: function (handler) {
      contextListeners.add(handler);
      return function () { contextListeners.delete(handler); };
    },
    resize: resize,
    autoResize: function () {
      var observer = new ResizeObserver(function () { resize(); });
      observer.observe(document.documentElement);
      if (document.body) observer.observe(document.body);
      resize();
    }
  };

  var api = new Proxy(own, {
    get: function (target, key) {
      return typeof key !== 'string' ? undefined : key in target ? target[key] : namespace(key);
    },
    set: function (target, key, value) {
      if (typeof key === 'string') target[key] = value;
      return true;
    }
  });
  w.qterm = api;

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data[marker] !== true) return;
    if (data.type === 'init' || data.type === 'context') {
      api.context = data.context || {};
      if (data.theme) applyTheme(data.theme);
      if (data.type === 'init') resolveReady(api.context);
      contextListeners.forEach(function (handler) { handler(api.context); });
    } else if (data.type === 'theme') {
      applyTheme(data.theme);
    } else if (data.type === 'event') {
      emit(data.name, data.payload);
    } else if (data.type === 'result') {
      var waiting = pending.get(data.callId);
      if (!waiting) return;
      pending.delete(data.callId);
      if (data.ok) waiting.resolve(data.result);
      else waiting.reject(new Error(data.error || 'The call failed.'));
    }
  });

  post({ type: 'hello' });
})();
`
