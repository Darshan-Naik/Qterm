package machines

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/hostlink"
)

func packed(t *testing.T, program string) []byte {
	t.Helper()
	var b bytes.Buffer
	z := gzip.NewWriter(&b)
	_, _ = z.Write([]byte(program))
	_ = z.Close()
	return b.Bytes()
}

func TestAHostIsDownloadedOnceAndOnlyAsListed(t *testing.T) {
	good := packed(t, "the host")
	asked, serve := 0, good
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		if r.URL.Path != "/v1/qterm-host-linux-arm64.gz" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(serve)
	}))
	defer srv.Close()
	dir := t.TempDir()
	list, _ := json.Marshal(map[string]hostSum{
		"linux-arm64": {SHA256: sumOf(good), Build: hostlink.BuildOf(strings.NewReader("the host"))},
		"linux-amd64": {SHA256: sumOf([]byte("x")), Build: "x"},
	})
	sums := filepath.Join(dir, "hosts.json")
	_ = os.WriteFile(sums, list, 0o600)
	h := &Hosts{Sums: sums, Cache: filepath.Join(dir, "cache"), From: srv.URL + "/v1/"}

	if h.build("linux-arm64") != hostlink.BuildOf(strings.NewReader("the host")) || h.build("plan9-mips") != "" || asked != 0 {
		t.Error("what it would install isn't known without a download")
	}
	// Something else in its place is never used, or kept.
	serve = packed(t, "something else")
	if _, err := h.open(t.Context(), "linux-arm64"); err == nil || !strings.Contains(err.Error(), "wasn't used") {
		t.Errorf("took another file: %v", err)
	}
	serve = good
	_ = os.WriteFile(filepath.Join(h.Cache, strings.Repeat("a", 64)+".gz"), []byte("old"), 0o600)
	for range 2 {
		raw, err := h.open(t.Context(), "linux-arm64")
		if err != nil || string(raw) != "the host" {
			t.Fatalf("open = %q, %v", raw, err)
		}
	}
	if asked != 2 {
		t.Errorf("asked %d times, want the bad one and one more", asked)
	}
	// One damaged on disk is fetched again.
	_ = os.WriteFile(filepath.Join(h.Cache, sumOf(good)+".gz"), []byte("broken"), 0o600)
	if raw, err := h.open(t.Context(), "linux-arm64"); err != nil || string(raw) != "the host" {
		t.Errorf("after damage: %q, %v", raw, err)
	}
	if _, err := h.open(t.Context(), "linux-amd64"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("missing from the release: %v", err)
	}
	if _, err := h.open(t.Context(), "plan9-mips"); err == nil {
		t.Error("gave a host for a machine there is none for")
	}
	if left, _ := os.ReadDir(h.Cache); len(left) != 1 {
		t.Errorf("kept %d files", len(left))
	}
}

func TestTheAppGoesBeforeInstallingAHost(t *testing.T) {
	s := shell{apps: []string{"/Applications/Qterm.app"}}.attachScript()
	running, app, host := strings.Index(s, `running && exec`), strings.Index(s, "q-term\" attach"), strings.Index(s, "exit 97")
	if running < 0 || app < running || host < app {
		t.Errorf("out of order: %s", s)
	}
}
