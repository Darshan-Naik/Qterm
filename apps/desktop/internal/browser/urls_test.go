package browser

import "testing"

func TestNormalizeURL(t *testing.T) {
	u, err := NormalizeURL("example.com")
	if err != nil || u != "https://example.com" {
		t.Fatalf("got %q %v", u, err)
	}
	if _, err := NormalizeURL("ftp://x"); err == nil {
		t.Fatal("expected ftp rejection")
	}
	if _, err := NormalizeURL(""); err == nil {
		t.Fatal("expected empty rejection")
	}
}

func TestNormalizeURL_FileOnlyInsideProjects(t *testing.T) {
	t.Cleanup(func() { SetFileRoots(nil) })
	SetFileRoots(nil)
	if _, err := NormalizeURL("file:///Users/me/app/index.html"); err == nil {
		t.Fatal("file URL allowed with no projects")
	}
	SetFileRoots(func() []string { return []string{"/Users/me/app", "", "relative/dir"} })
	ok := []string{
		"file:///Users/me/app/index.html",
		"file:///Users/me/app",
		"file://localhost/Users/me/app/dist/a.html",
	}
	for _, raw := range ok {
		if _, err := NormalizeURL(raw); err != nil {
			t.Errorf("%s refused: %v", raw, err)
		}
	}
	bad := []string{
		"file:///etc/passwd",
		"file:///Users/me/application/index.html",
		"file:///Users/me/app/../secrets.txt",
		"file:///Users/me/app/%2e%2e/secrets.txt",
		"file://evil.example/Users/me/app/index.html",
		"file:relative/dir/x.html",
	}
	for _, raw := range bad {
		if _, err := NormalizeURL(raw); err == nil {
			t.Errorf("%s allowed", raw)
		}
	}
	if _, err := NormalizeURL("http://localhost:3000"); err != nil {
		t.Fatalf("http refused: %v", err)
	}
}
