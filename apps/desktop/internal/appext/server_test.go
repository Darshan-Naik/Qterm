package appext

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func newTestServer(t *testing.T, extID string, files map[string]string) *Server {
	t.Helper()
	srv, _ := newGrantedTestServer(t, extID, nil, files)
	return srv
}

// newGrantedTestServer serves extID asking for and granted caps; grants change
// between requests through the registry's persistence, as the app's do.
func newGrantedTestServer(t *testing.T, extID string, caps []string, files map[string]string) (*Server, *Registry) {
	t.Helper()
	dir := t.TempDir()
	for rel, content := range files {
		dst := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(dst, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	persist := &memPersist{
		records: map[string]Record{
			extID: {ID: extID, Enabled: true, Granted: caps},
		},
	}
	reg := NewRegistry(persist)
	reg.Set(&Loaded{
		ID:       extID,
		Dir:      dir,
		Manifest: &Manifest{ID: extID, Name: "Test", Version: "1.0.0", Capabilities: caps},
	})
	return NewServer(reg), reg
}

func TestServerSDKServedWithoutToken(t *testing.T) {
	srv := newTestServer(t, "demo", map[string]string{
		"index.html": "<!doctype html><script src=\"/__sdk.js\"></script>",
	})

	for _, path := range []string{SDKPath, "/ext/demo/__sdk.js"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		if path == SDKPath {
			srv.handleSDK(rec, req)
		} else {
			srv.handleExt(rec, req)
		}
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s: status %d, want 200", path, rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, "text/javascript") {
			t.Fatalf("GET %s: unexpected content-type %q", path, ct)
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
			t.Fatalf("GET %s: missing CORS header, got %q", path, got)
		}
		body := rec.Body.String()
		if !strings.Contains(body, "w.qterm = api") || !strings.Contains(body, "color-scheme:inherit") {
			t.Fatalf("GET %s: unexpected SDK payload", path)
		}
	}
}

func TestServerCookieAuthAndSubresources(t *testing.T) {
	srv := newTestServer(t, "demo", map[string]string{
		"index.html": "<!doctype html>\n<meta charset=\"utf-8\" />\n<script src=\"/__sdk.js\"></script>\n<script src=\"app.js\"></script>",
		"app.js":     "console.log('ok');",
	})

	// Unauthenticated request to extension asset must be rejected.
	unauth := httptest.NewRecorder()
	srv.handleExt(unauth, httptest.NewRequest(http.MethodGet, "/ext/demo/index.html", nil))
	if unauth.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated HTML status = %d, want 401", unauth.Code)
	}

	// Token query param authorizes HTML load and sets HttpOnly SameSite=Lax cookie.
	htmlRec := httptest.NewRecorder()
	srv.handleExt(htmlRec, httptest.NewRequest(http.MethodGet, "/ext/demo/index.html?token="+srv.token, nil))
	if htmlRec.Code != http.StatusOK {
		t.Fatalf("authorized HTML status = %d, want 200", htmlRec.Code)
	}
	var tokenCookie *http.Cookie
	for _, c := range htmlRec.Result().Cookies() {
		if c.Name == extTokenCookieName {
			tokenCookie = c
		}
	}
	if tokenCookie == nil {
		t.Fatalf("expected %s cookie to be set", extTokenCookieName)
	}
	if tokenCookie.Value != srv.token || !tokenCookie.HttpOnly || tokenCookie.SameSite != http.SameSiteLaxMode || tokenCookie.Path != "/" {
		t.Fatalf("unexpected cookie attributes: %+v", tokenCookie)
	}

	// Subresource without token or cookie must fail.
	subUnauth := httptest.NewRecorder()
	srv.handleExt(subUnauth, httptest.NewRequest(http.MethodGet, "/ext/demo/app.js", nil))
	if subUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated subresource status = %d, want 401", subUnauth.Code)
	}

	// Subresource with the session cookie succeeds without ?token=.
	subReq := httptest.NewRequest(http.MethodGet, "/ext/demo/app.js", nil)
	subReq.AddCookie(tokenCookie)
	subRec := httptest.NewRecorder()
	srv.handleExt(subRec, subReq)
	if subRec.Code != http.StatusOK {
		t.Fatalf("cookie-authorized subresource status = %d, want 200", subRec.Code)
	}
	if strings.TrimSpace(subRec.Body.String()) != "console.log('ok');" {
		t.Fatalf("unexpected subresource body: %q", subRec.Body.String())
	}
}

func TestServerHTMLBootStyleScheme(t *testing.T) {
	srv := newTestServer(t, "demo", map[string]string{
		"builtin.html": "<!doctype html>\n<meta charset=\"utf-8\" />\n<header>Title</header>",
		"full.html":    "<!DOCTYPE html><html><head><title>App</title></head><body>Hi</body></html>",
	})

	// Default scheme is dark, inserted right after <!doctype html> (not inside <header>).
	recDark := httptest.NewRecorder()
	srv.handleExt(recDark, httptest.NewRequest(http.MethodGet, "/ext/demo/builtin.html?token="+srv.token, nil))
	if recDark.Code != http.StatusOK {
		t.Fatalf("builtin dark status = %d, want 200", recDark.Code)
	}
	darkBody := recDark.Body.String()
	if !strings.HasPrefix(darkBody, "<!doctype html><style data-qterm-boot>") {
		t.Fatalf("expected boot style immediately after doctype, got %q", darkBody)
	}
	if !strings.Contains(darkBody, "color-scheme:dark") || !strings.Contains(darkBody, "background:transparent") {
		t.Fatalf("expected dark transparent boot style, got %q", darkBody)
	}

	// Explicit scheme=light is injected right after <head>.
	recLight := httptest.NewRecorder()
	srv.handleExt(recLight, httptest.NewRequest(http.MethodGet, "/ext/demo/full.html?token="+srv.token+"&scheme=light", nil))
	if recLight.Code != http.StatusOK {
		t.Fatalf("full light status = %d, want 200", recLight.Code)
	}
	lightBody := recLight.Body.String()
	if !strings.Contains(lightBody, "<head><style data-qterm-boot>") || !strings.Contains(lightBody, "color-scheme:light") {
		t.Fatalf("expected light boot style inside <head>, got %q", lightBody)
	}

	// Invalid scheme values fall back to dark.
	recInvalid := httptest.NewRecorder()
	srv.handleExt(recInvalid, httptest.NewRequest(http.MethodGet, "/ext/demo/full.html?token="+srv.token+"&scheme=evil;background:red", nil))
	if !strings.Contains(recInvalid.Body.String(), "color-scheme:dark") {
		t.Fatalf("expected invalid scheme to fall back to dark, got %q", recInvalid.Body.String())
	}
}

func getExt(t *testing.T, srv *Server, path string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Host = "127.0.0.1:4321"
	rec := httptest.NewRecorder()
	switch {
	case strings.HasPrefix(path, tokenPathPrefix):
		srv.handleTokenPath(rec, req)
	default:
		srv.handleExt(rec, req)
	}
	return rec
}

func TestServerPagePolicyFollowsNetworkGrant(t *testing.T) {
	srv, reg := newGrantedTestServer(t, "demo", []string{"network"}, map[string]string{
		"index.html": "<!doctype html><script src=\"/__sdk.js\"></script>",
		"worker.js":  "self.onmessage = () => {};",
	})
	own := "http://127.0.0.1:4321/ext/demo/ http://127.0.0.1:4321/t/" + srv.token + "/ext/demo/ http://127.0.0.1:4321/__sdk.js"

	rec := getExt(t, srv, "/ext/demo/index.html?token="+srv.token)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", rec.Code)
	}
	csp := rec.Header().Get("Content-Security-Policy")
	for _, want := range []string{
		"default-src " + own + " data: blob:",
		"script-src " + own + " 'unsafe-inline' 'unsafe-eval' blob: https:",
		"connect-src " + own + " data: blob: https: wss:",
		"img-src " + own + " data: blob: https: wss:",
		"font-src " + own + " data: https:",
		"frame-src 'none'",
		"form-action 'none'",
		"base-uri 'none'",
	} {
		if !strings.Contains(csp, want) {
			t.Fatalf("granted CSP lacks %q:\n%s", want, csp)
		}
	}

	// Revoked: the next load gets no remote sources at all.
	reg.persist.UpdateRecord("demo", func(r *Record) { r.Granted = nil })
	rec = getExt(t, srv, "/ext/demo/index.html?token="+srv.token)
	csp = rec.Header().Get("Content-Security-Policy")
	if csp == "" {
		t.Fatal("HTML response has no CSP")
	}
	if strings.Contains(csp, "https:") || strings.Contains(csp, "wss:") {
		t.Fatalf("CSP without the grant allows the network:\n%s", csp)
	}
	if !strings.Contains(csp, "connect-src "+own+" data: blob:;") {
		t.Fatalf("CSP without the grant lacks the extension's own sources:\n%s", csp)
	}

	// Scripts carry it too: a worker takes its policy from its script.
	js := getExt(t, srv, "/ext/demo/worker.js?token="+srv.token)
	if got := js.Header().Get("Content-Security-Policy"); got != csp {
		t.Fatalf("worker script CSP = %q, want %q", got, csp)
	}
}

func TestPagePolicyFallsBackToSelf(t *testing.T) {
	csp := pagePolicy("", "tok", "demo", false)
	if !strings.HasPrefix(csp, "default-src 'self' data: blob:;") {
		t.Fatalf("unexpected CSP without an origin: %s", csp)
	}
	req := httptest.NewRequest(http.MethodGet, "/ext/demo/a.html", nil)
	req.Host = "evil\"; x"
	if got := requestOrigin(req); got != "" {
		t.Fatalf("requestOrigin(%q) = %q, want empty", req.Host, got)
	}
}

func TestServerTokenPathServesStylesheetAssets(t *testing.T) {
	srv := newTestServer(t, "dusk", map[string]string{
		"theme/dusk.css":  "@font-face{src:url(../fonts/a.woff2)}",
		"fonts/a.woff2":   "font-bytes",
		"theme/bg.png":    "png",
		"../outside.woff": "secret",
	})
	base := tokenPathPrefix + srv.token + "/ext/dusk/"

	for path, body := range map[string]string{
		base + "theme/dusk.css": "@font-face{src:url(../fonts/a.woff2)}",
		base + "fonts/a.woff2":  "font-bytes",
		base + "theme/bg.png":   "png",
	} {
		rec := getExt(t, srv, path)
		if rec.Code != http.StatusOK || rec.Body.String() != body {
			t.Fatalf("GET %s: %d %q", path, rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Access-Control-Allow-Origin") != "*" {
			t.Fatalf("GET %s: missing CORS header", path)
		}
	}

	for _, path := range []string{
		tokenPathPrefix + "wrong/ext/dusk/fonts/a.woff2",
		tokenPathPrefix + "/ext/dusk/fonts/a.woff2",
		tokenPathPrefix + srv.token,
	} {
		if rec := getExt(t, srv, path); rec.Code != http.StatusUnauthorized && rec.Code != http.StatusNotFound {
			t.Fatalf("GET %s: status %d, want refused", path, rec.Code)
		}
	}
	for _, path := range []string{
		base + "../outside.woff",
		base + "%2e%2e/outside.woff",
		tokenPathPrefix + srv.token + "/ext/other/fonts/a.woff2",
		tokenPathPrefix + srv.token + "/catalog/a.png",
	} {
		if rec := getExt(t, srv, path); rec.Code == http.StatusOK {
			t.Fatalf("GET %s: served %q, want refused", path, rec.Body.String())
		}
	}
}
