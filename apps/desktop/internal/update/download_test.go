package update

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestIsInstallerURL(t *testing.T) {
	if !IsInstallerURL("https://github.com/x/Qterm-macos-arm64.dmg") {
		t.Fatal("dmg")
	}
	if !IsInstallerURL("https://ex/Qterm-macos-arm64.dmg?token=1") {
		t.Fatal("query")
	}
	if !IsInstallerURL("https://github.com/x/Qterm-linux-amd64.tar.gz") {
		t.Fatal("linux tar.gz")
	}
	if !IsInstallerURL("https://ex/Qterm-linux-arm64.tar.gz?sig=abc") {
		t.Fatal("linux query")
	}
	if !IsInstallerURL("https://github.com/x/Qterm-windows-amd64.zip") {
		t.Fatal("windows zip")
	}
	if !IsInstallerURL("https://ex/Qterm-windows-arm64.zip?sig=xyz") {
		t.Fatal("windows query")
	}
	if IsInstallerURL("https://github.com/Darshan-Naik/Qterm/releases/tag/v1.6.4") {
		t.Fatal("html")
	}
	if IsInstallerURL("") {
		t.Fatal("empty")
	}
}

func TestCacheFile(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	path, err := CacheFile("v1.6.5")
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(path) != "Qterm-1.6.5-macos-arm64.dmg" {
		t.Fatalf("base = %s", filepath.Base(path))
	}
}

func TestDownloadAndCachedReady(t *testing.T) {
	body := []byte("dmg-bytes-here")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(body)
	}))
	t.Cleanup(srv.Close)

	dest := filepath.Join(t.TempDir(), "Qterm-1.8.0-macos-arm64.dmg")
	var lastB, lastT int64
	if err := Download(context.Background(), srv.URL, dest, func(b, total int64) {
		lastB, lastT = b, total
	}); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(body) {
		t.Fatalf("got %q", got)
	}
	if lastB != int64(len(body)) {
		t.Fatalf("progress bytes = %d", lastB)
	}
	if lastT != int64(len(body)) {
		t.Fatalf("progress total = %d", lastT)
	}

	// Second fetch with matching size should reuse the file.
	if err := Download(context.Background(), srv.URL, dest, nil); err != nil {
		t.Fatal(err)
	}
}

func TestCacheVersion(t *testing.T) {
	if got := cacheVersion("Qterm-1.6.2-macos-arm64.dmg"); got != "1.6.2" {
		t.Fatalf("got %q", got)
	}
	if got := cacheVersion("Qterm-1.6.2-macos-arm64.dmg.part"); got != "1.6.2" {
		t.Fatalf("part %q", got)
	}
	if got := cacheVersion("Qterm-2.12.13-linux-amd64.tar.gz"); got != "2.12.13" {
		t.Fatalf("linux amd64 %q", got)
	}
	if got := cacheVersion("Qterm-2.12.13-linux-arm64.tar.gz.ok"); got != "2.12.13" {
		t.Fatalf("linux arm64 ok %q", got)
	}
	if got := cacheVersion("Qterm-2.13.1-windows-amd64.zip"); got != "2.13.1" {
		t.Fatalf("windows amd64 %q", got)
	}
	if got := cacheVersion("Qterm-2.13.1-windows-arm64.zip.part"); got != "2.13.1" {
		t.Fatalf("windows arm64 part %q", got)
	}
	if got := cacheVersion("notes.txt"); got != "" {
		t.Fatalf("other %q", got)
	}
}

func TestRemoveStaleCache(t *testing.T) {
	root := t.TempDir()
	t.Setenv("HOME", root)
	t.Setenv("XDG_CACHE_HOME", root)
	dir, err := CacheDir()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	old := filepath.Join(dir, "Qterm-1.6.2-macos-arm64.dmg")
	part := filepath.Join(dir, "Qterm-1.6.2-macos-arm64.dmg.part")
	keep := filepath.Join(dir, "Qterm-1.7.0-macos-arm64.dmg")
	if err := os.WriteFile(old, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(part, []byte("p"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(keep, []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := RemoveStaleCache("v1.7.0"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Fatal("older dmg should be removed")
	}
	if _, err := os.Stat(part); !os.IsNotExist(err) {
		t.Fatal("older part should be removed")
	}
	if _, err := os.Stat(keep); err != nil {
		t.Fatal("latest dmg should remain")
	}
}

func TestDownloadHTTPError(t *testing.T) {
	prevRetry := downloadRetry
	downloadRetry = 0
	t.Cleanup(func() { downloadRetry = prevRetry })

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "nope", http.StatusBadGateway)
	}))
	t.Cleanup(srv.Close)
	dest := filepath.Join(t.TempDir(), "x.dmg")
	err := Download(context.Background(), srv.URL, dest, nil)
	if err == nil {
		t.Fatal("expected error")
	}
	if strings.Contains(err.Error(), "http") || strings.Contains(err.Error(), srv.URL) {
		t.Fatalf("user-facing error leaked internals: %q", err)
	}
}

func TestDownloadHTTPNotFound(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "missing", http.StatusNotFound)
	}))
	t.Cleanup(srv.Close)
	dest := filepath.Join(t.TempDir(), "x.dmg")
	err := Download(context.Background(), srv.URL, dest, nil)
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestDownloadRetriesUnexpectedEOF(t *testing.T) {
	prevRetry := downloadRetry
	downloadRetry = 0
	t.Cleanup(func() { downloadRetry = prevRetry })

	body := []byte("dmg-bytes-here")
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hits.Add(1) == 1 {
			hj, ok := w.(http.Hijacker)
			if !ok {
				t.Fatal("no hijack")
			}
			conn, _, err := hj.Hijack()
			if err != nil {
				t.Fatal(err)
			}
			_ = conn.Close()
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(body)
	}))
	t.Cleanup(srv.Close)

	dest := filepath.Join(t.TempDir(), "Qterm-1.8.0-macos-arm64.dmg")
	if err := Download(context.Background(), srv.URL, dest, nil); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(body) {
		t.Fatalf("got %q", got)
	}
	if hits.Load() < 2 {
		t.Fatalf("hits = %d, want retry", hits.Load())
	}
}

func TestUserDownloadErrorHidesURL(t *testing.T) {
	raw := errors.New(`Get "https://release-assets.githubusercontent.com/github-production-release-asset/1?sig=x": unexpected EOF`)
	got := UserDownloadError(raw)
	if strings.Contains(got, "http") || strings.Contains(got, "EOF") {
		t.Fatalf("leaked: %q", got)
	}
	if got != "The download was interrupted. Check your network, then try again." {
		t.Fatalf("got %q", got)
	}
}

func TestDownloadCancel(t *testing.T) {
	started := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
	}))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithCancel(context.Background())
	go func() {
		<-started
		cancel()
	}()
	dest := filepath.Join(t.TempDir(), "x.dmg")
	err := Download(ctx, srv.URL, dest, nil)
	if err == nil {
		t.Fatal("expected cancel")
	}
}

func TestDownloadGivesUpOnAStalledConnection(t *testing.T) {
	prevRetry, prevStall := downloadRetry, downloadStall
	downloadRetry, downloadStall = 0, 60*time.Millisecond
	t.Cleanup(func() { downloadRetry, downloadStall = prevRetry, prevStall })

	body := []byte("dmg-bytes-here")
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", strconv.Itoa(len(body)))
		if hits.Add(1) == 1 {
			_, _ = w.Write(body[:4])
			w.(http.Flusher).Flush()
			<-r.Context().Done() // open, and silent
			return
		}
		_, _ = w.Write(body)
	}))
	t.Cleanup(srv.Close)

	dest := filepath.Join(t.TempDir(), "x.dmg")
	if err := Download(context.Background(), srv.URL, dest, nil); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(dest); string(got) != string(body) || hits.Load() != 2 {
		t.Fatalf("got %q after %d tries", got, hits.Load())
	}
}

func TestFetchOffersOnlyWholeInstallers(t *testing.T) {
	root := t.TempDir()
	t.Setenv("HOME", root)
	t.Setenv("XDG_CACHE_HOME", root)
	prev := imageIntact
	t.Cleanup(func() { imageIntact = prev })
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("dmg")) }))
	t.Cleanup(srv.Close)

	imageIntact = func(string) error { return nil }
	if _, err := Fetch(context.Background(), Status{LatestVersion: "2.0.0", DownloadURL: srv.URL}, nil); err != nil {
		t.Fatal(err)
	}
	imageIntact = func(string) error { return errors.New("checksum") }
	if _, err := Fetch(context.Background(), Status{LatestVersion: "2.1.0", DownloadURL: srv.URL}, nil); err == nil {
		t.Fatal("offered a damaged installer")
	}
	if v, _, ok := NewestReady(); !ok || v != "2.0.0" {
		t.Fatalf("falls back to %q %v", v, ok)
	}
	if _, ok := CachedReady("2.1.0"); ok {
		t.Fatal("kept the damaged one")
	}
	imageIntact = func(string) error { return nil }
	if _, err := Fetch(context.Background(), Status{LatestVersion: "2.1.0", DownloadURL: srv.URL}, nil); err != nil {
		t.Fatal(err)
	}
	if _, ok := CachedReady("2.0.0"); ok {
		t.Fatal("the older one is still there")
	}
	dir, _ := CacheDir()
	if left, _ := filepath.Glob(filepath.Join(dir, "*2.0.0*")); len(left) != 0 {
		t.Fatalf("left behind %v", left)
	}
	if err := RemoveInstalled("2.0.0"); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := NewestReady(); !ok {
		t.Fatal("removed one still to be installed")
	}
	if err := RemoveInstalled("2.1.0"); err != nil {
		t.Fatal(err)
	}
	if left, _ := filepath.Glob(filepath.Join(dir, "*.dmg*")); len(left) != 0 {
		t.Fatalf("kept what is installed: %v", left)
	}
}
