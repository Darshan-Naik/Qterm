package update

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const (
	downloadHeaderTimeout = 30 * time.Second
	downloadTLSTimeout    = 15 * time.Second
)

// downloadStall is how long a download may go without a byte before it is given
// up and tried again. There is no limit on the whole: a slow line gets there.
var downloadStall = 45 * time.Second

var errStalled = errors.New("update download: timeout, nothing received")

var (
	downloadAttempts = 3
	// downloadRetry is the wait before the second try, and grows with each: a
	// network that just dropped takes a moment to come back.
	downloadRetry = 5 * time.Second
)

// IsInstallerURL reports a release installer we can apply, not an HTML page.
func IsInstallerURL(raw string) bool {
	u := strings.ToLower(strings.TrimSpace(raw))
	if i := strings.IndexByte(u, '?'); i >= 0 {
		u = u[:i]
	}
	return strings.HasSuffix(u, ".dmg") || strings.HasSuffix(u, ".tar.gz") || strings.HasSuffix(u, ".zip")
}

// CacheDir is ~/Library/Caches/Qterm/updates (or the OS cache equivalent).
func CacheDir() (string, error) {
	root, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(root, "Qterm", "updates"), nil
}

func installerExt(goos string) string {
	switch goos {
	case "linux":
		return ".tar.gz"
	case "windows":
		return ".zip"
	default:
		return ".dmg"
	}
}

func cacheFileName(version, goos, goarch string) string {
	v := Normalize(version)
	if v == "" {
		v = "latest"
	}
	switch goos {
	case "linux":
		return "Qterm-" + v + "-linux-" + goarch + ".tar.gz"
	case "windows":
		return "Qterm-" + v + "-windows-" + goarch + ".zip"
	default:
		return "Qterm-" + v + "-macos-arm64.dmg"
	}
}

// CacheFile is the local installer path for a version.
func CacheFile(version string) (string, error) {
	dir, err := CacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, cacheFileName(version, runtime.GOOS, runtime.GOARCH)), nil
}

// CachedReady reports a non-empty cached installer for version.
func CachedReady(version string) (string, bool) {
	path, err := CacheFile(version)
	if err != nil {
		return "", false
	}
	st, err := os.Stat(path)
	if err != nil || st.Size() == 0 {
		return "", false
	}
	return path, true
}

// NewestReady is the newest verified installer on disk.
func NewestReady() (version, path string, ok bool) {
	dir, err := CacheDir()
	if err != nil {
		return "", "", false
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", "", false
	}
	ext := installerExt(runtime.GOOS)
	for _, e := range entries {
		if !strings.HasSuffix(e.Name(), ext) {
			continue
		}
		v := cacheVersion(e.Name())
		if v == "" || (ok && Compare(v, version) <= 0) {
			continue
		}
		if p, ready := CachedReady(v); ready && verified(p) {
			version, path, ok = v, p, true
		}
	}
	return version, path, ok
}

// Fetch downloads the installer for a release and checks it is whole. Older
// ones are only cleared away once it is, as until then they are what there is
// to fall back to.
func Fetch(ctx context.Context, found Status, progress func(bytes, total int64)) (string, error) {
	path, err := CacheFile(found.LatestVersion)
	if err != nil {
		return "", err
	}
	if err := Download(ctx, found.DownloadURL, path, progress); err != nil {
		return "", err
	}
	if err := Verify(path); err != nil {
		return "", err
	}
	_ = RemoveStaleCache(found.LatestVersion)
	return path, nil
}

func cacheVersion(name string) string {
	name = strings.TrimSuffix(name, verifiedSuffix)
	name = strings.TrimSuffix(name, ".part")
	const prefix = "Qterm-"
	if !strings.HasPrefix(name, prefix) {
		return ""
	}
	rest := strings.TrimPrefix(name, prefix)
	for _, suffix := range []string{
		"-macos-arm64.dmg",
		"-linux-amd64.tar.gz",
		"-linux-arm64.tar.gz",
		"-windows-amd64.zip",
		"-windows-arm64.zip",
	} {
		if strings.HasSuffix(rest, suffix) {
			return Normalize(strings.TrimSuffix(rest, suffix))
		}
	}
	return ""
}

// RemoveStaleCache deletes cached installers older than latest.
func RemoveStaleCache(latest string) error {
	return removeCached(latest, func(order int) bool { return order < 0 })
}

// RemoveInstalled deletes the installer of the version now running, and older
// ones: they have done their job.
func RemoveInstalled(current string) error {
	return removeCached(current, func(order int) bool { return order <= 0 })
}

// removeCached deletes the installers whose order next to version is spent.
func removeCached(version string, spent func(order int) bool) error {
	version = Normalize(version)
	if version == "" {
		return nil
	}
	dir, err := CacheDir()
	if err != nil {
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		ver := cacheVersion(e.Name())
		if ver == "" || !spent(Compare(ver, version)) {
			continue
		}
		_ = os.Remove(filepath.Join(dir, e.Name()))
	}
	return nil
}

func downloadClient(forceHTTP1 bool) *http.Client {
	tr, _ := http.DefaultTransport.(*http.Transport)
	if tr != nil {
		tr = tr.Clone()
	} else {
		tr = &http.Transport{}
	}
	tr.ResponseHeaderTimeout = downloadHeaderTimeout
	tr.TLSHandshakeTimeout = downloadTLSTimeout
	if forceHTTP1 {
		// GitHub's asset CDN sometimes closes HTTP/2 streams with unexpected EOF.
		tr.ForceAttemptHTTP2 = false
		tr.TLSNextProto = map[string]func(authority string, c *tls.Conn) http.RoundTripper{}
	}
	return &http.Client{Transport: tr}
}

type downloadHTTPError struct{ status int }

func (e downloadHTTPError) Error() string {
	return fmt.Sprintf("update download: HTTP %d", e.status)
}

func isUnexpectedEOF(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "unexpected eof") ||
		strings.Contains(msg, "connection reset") ||
		strings.Contains(msg, "broken pipe") ||
		strings.Contains(msg, "server closed idle connection")
}

func downloadRetryable(err error) bool {
	if err == nil || errors.Is(err, context.Canceled) {
		return false
	}
	var he downloadHTTPError
	if errors.As(err, &he) {
		return he.status == http.StatusTooManyRequests || he.status >= 500
	}
	if errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	msg := strings.ToLower(err.Error())
	if strings.Contains(msg, "http 4") {
		return false
	}
	return true
}

// UserDownloadError is a short message for the update dialog. Never include URLs.
func UserDownloadError(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, context.Canceled) {
		return ""
	}
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "unexpected eof"),
		strings.Contains(msg, "connection reset"),
		strings.Contains(msg, "broken pipe"),
		strings.Contains(msg, "i/o timeout"),
		strings.Contains(msg, "timeout"),
		strings.Contains(msg, "incomplete"):
		return "The download was interrupted. Check your network, then try again."
	case strings.Contains(msg, "no such host"),
		strings.Contains(msg, "network is unreachable"),
		strings.Contains(msg, "connection refused"):
		return "Couldn't reach GitHub. Check your network, then try again."
	}
	var he downloadHTTPError
	if errors.As(err, &he) || strings.Contains(msg, "http ") {
		return "GitHub did not send the installer. Try again in a bit."
	}
	return "Couldn't download the update. Try again."
}

type countWriter struct {
	n     int64
	fn    func(int64)
	heard func()
	last  time.Time
}

func (w *countWriter) Write(p []byte) (int, error) {
	n, err := len(p), error(nil)
	w.n += int64(n)
	if w.heard != nil {
		w.heard()
	}
	if w.fn != nil {
		now := time.Now()
		if w.last.IsZero() || now.Sub(w.last) >= 200*time.Millisecond {
			w.last = now
			w.fn(w.n)
		}
	}
	return n, err
}

// Download fetches url into dest (tmp + rename). progress may be nil.
// Transient GitHub CDN drops (unexpected EOF) are retried, then HTTP/1.1.
func Download(ctx context.Context, url, dest string, progress func(bytes, total int64)) error {
	if strings.TrimSpace(url) == "" {
		return fmt.Errorf("%s", UserDownloadError(fmt.Errorf("empty download URL")))
	}
	if dest == "" {
		return fmt.Errorf("%s", UserDownloadError(fmt.Errorf("empty destination")))
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return fmt.Errorf("%s", UserDownloadError(err))
	}

	var last error
	http1 := false
	for i := 0; i < downloadAttempts; i++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		if i > 0 {
			timer := time.NewTimer(time.Duration(i) * downloadRetry)
			select {
			case <-ctx.Done():
				timer.Stop()
				return ctx.Err()
			case <-timer.C:
			}
		}
		err := downloadOnce(ctx, url, dest, progress, http1)
		if err == nil {
			return nil
		}
		last = err
		Log(fmt.Sprintf("%s: attempt %d of %d failed", filepath.Base(dest), i+1, downloadAttempts), err)
		if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
			return err
		}
		if !downloadRetryable(err) {
			return fmt.Errorf("%s", UserDownloadError(err))
		}
		if isUnexpectedEOF(err) {
			http1 = true
		}
	}
	return fmt.Errorf("%s", UserDownloadError(last))
}

func downloadOnce(ctx context.Context, url, dest string, progress func(bytes, total int64), forceHTTP1 bool) error {
	ctx, giveUp := context.WithCancelCause(ctx)
	defer giveUp(nil)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Qterm")
	req.Header.Set("Accept", "application/octet-stream")

	res, err := downloadClient(forceHTTP1).Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return downloadHTTPError{status: res.StatusCode}
	}
	total := res.ContentLength
	if st, err := os.Stat(dest); err == nil && total > 0 && st.Size() == total {
		if progress != nil {
			progress(total, total)
		}
		return nil
	}

	part := dest + ".part"
	f, err := os.Create(part)
	if err != nil {
		return err
	}
	stall := time.AfterFunc(downloadStall, func() { giveUp(errStalled) })
	defer stall.Stop()
	cw := &countWriter{heard: func() { stall.Reset(downloadStall) }, fn: func(n int64) {
		if progress != nil {
			progress(n, total)
		}
	}}
	_, copyErr := io.Copy(f, io.TeeReader(res.Body, cw))
	closeErr := f.Close()
	if copyErr != nil {
		_ = os.Remove(part)
		if errors.Is(context.Cause(ctx), errStalled) {
			return errStalled
		}
		return copyErr
	}
	if closeErr != nil {
		_ = os.Remove(part)
		return closeErr
	}
	if total > 0 && cw.n != total {
		_ = os.Remove(part)
		return fmt.Errorf("update download: incomplete (%d of %d bytes)", cw.n, total)
	}
	if progress != nil {
		progress(cw.n, total)
	}
	if err := os.Rename(part, dest); err != nil {
		_ = os.Remove(part)
		return err
	}
	return nil
}
