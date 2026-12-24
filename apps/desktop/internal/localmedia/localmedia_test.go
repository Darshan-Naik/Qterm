package localmedia

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func write(t *testing.T, dir, name, body string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return real
}

func fetch(t *testing.T, url string, set func(*http.Request)) (*http.Response, string) {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	if set != nil {
		set(req)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

func TestServesOnlyGrantedMedia(t *testing.T) {
	dir := t.TempDir()
	video := write(t, dir, "clip.mp4", "0123456789")
	secret := write(t, dir, "secret.txt", "no")
	if err := os.Symlink(secret, filepath.Join(dir, "innocent.png")); err != nil {
		t.Fatal(err)
	}
	s := &Server{}
	defer s.Stop()
	for _, path := range []string{secret, filepath.Join(dir, "innocent.png"), filepath.Join(dir, "gone.png"), dir, "clip.mp4"} {
		if f, ok := s.Grant(path); ok {
			t.Errorf("granted %s: %+v", path, f)
		}
	}
	f, ok := s.Grant(video)
	if !ok || f.Kind != Video {
		t.Fatalf("grant: %+v %v", f, ok)
	}
	if again, _ := s.Grant(video); again.URL != f.URL {
		t.Fatal("the same file has one address")
	}
	res, body := fetch(t, f.URL, nil)
	if res.StatusCode != 200 || body != "0123456789" || res.Header.Get("Content-Type") != "video/mp4" {
		t.Fatalf("%d %q %v", res.StatusCode, body, res.Header)
	}
	base := f.URL[:strings.LastIndex(f.URL, "/")]
	if res, _ := fetch(t, base+"/"+strings.Repeat("0", 32)+".mp4", nil); res.StatusCode != 404 {
		t.Fatalf("a guess: %d", res.StatusCode)
	}
	if res, _ := fetch(t, f.URL, func(r *http.Request) { r.Host = "evil.example" }); res.StatusCode != 404 {
		t.Fatalf("another name for this machine: %d", res.StatusCode)
	}
	// Replaced by a link to something else after it was granted.
	if err := os.Remove(video); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(secret, video); err != nil {
		t.Fatal(err)
	}
	if res, body := fetch(t, f.URL, nil); res.StatusCode != 404 {
		t.Fatalf("followed a swapped link: %d %q", res.StatusCode, body)
	}
}

func TestRanges(t *testing.T) {
	s := &Server{}
	defer s.Stop()
	f, ok := s.Grant(write(t, t.TempDir(), "a.mp3", "0123456789"))
	if !ok {
		t.Fatal("not granted")
	}
	cases := []struct{ ask, body, span string }{
		{"bytes=0-1", "01", "bytes 0-1/10"},
		{"bytes=4-", "456789", "bytes 4-9/10"},
		{"bytes=-3", "789", "bytes 7-9/10"},
	}
	for _, c := range cases {
		res, body := fetch(t, f.URL, func(r *http.Request) { r.Header.Set("Range", c.ask) })
		if res.StatusCode != http.StatusPartialContent || body != c.body || res.Header.Get("Content-Range") != c.span {
			t.Errorf("%s: %d %q %s", c.ask, res.StatusCode, body, res.Header.Get("Content-Range"))
		}
	}
	res, _ := fetch(t, f.URL, func(r *http.Request) { r.Header.Set("Range", "bytes=50-") })
	if res.StatusCode != http.StatusRequestedRangeNotSatisfiable {
		t.Errorf("past the end: %d", res.StatusCode)
	}
}
