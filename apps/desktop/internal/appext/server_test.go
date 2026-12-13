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
			extID: {ID: extID, Enabled: true},
		},
	}
	reg := NewRegistry(persist)
	reg.Set(&Loaded{
		ID:       extID,
		Dir:      dir,
		Manifest: &Manifest{ID: extID, Name: "Test", Version: "1.0.0"},
	})
	return NewServer(reg)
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
