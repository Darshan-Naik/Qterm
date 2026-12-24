package browser

import "testing"

func TestNormalizeURL(t *testing.T) {
	SetFileRoots(func() []string { return []string{"/Users/me/p"} })
	t.Cleanup(func() { SetFileRoots(nil) })
	cases := map[string]string{
		"example.com":           "https://example.com",
		"localhost:5173/app":    "http://localhost:5173/app",
		"127.0.0.1:8080":        "http://127.0.0.1:8080",
		"http://example.com/x":  "http://example.com/x",
		"about:blank":           "about:blank",
		"/Users/me/p/index.htm": "file:///Users/me/p/index.htm",
	}
	for in, want := range cases {
		got, err := NormalizeURL(in)
		if err != nil || got != want {
			t.Errorf("NormalizeURL(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, bad := range []string{"", "ftp://x", "javascript:alert(1)"} {
		if _, err := NormalizeURL(bad); err == nil {
			t.Errorf("NormalizeURL(%q) should fail", bad)
		}
	}
}

func TestResolveInput(t *testing.T) {
	cases := map[string]string{
		"":                     BlankURL,
		"example.com/docs":     "https://example.com/docs",
		"localhost:3000":       "http://localhost:3000",
		"app.localhost":        "http://app.localhost",
		"10.0.0.2:8080":        "https://10.0.0.2:8080",
		"https://x.dev/a?b=1":  "https://x.dev/a?b=1",
		"how to center a div":  "https://www.google.com/search?q=how+to+center+a+div",
		"golang":               "https://www.google.com/search?q=golang",
		"/tmp/site/index.html": "file:///tmp/site/index.html",
	}
	for in, want := range cases {
		if got := ResolveInput(in); got != want {
			t.Errorf("ResolveInput(%q) = %q; want %q", in, got, want)
		}
	}
}

func TestAllowedPage(t *testing.T) {
	SetFileRoots(func() []string { return []string{"/p"} })
	t.Cleanup(func() { SetFileRoots(nil) })
	if !AllowedPage("https://a.b", true) || !AllowedPage("about:blank", true) {
		t.Fatal("web and blank pages are allowed")
	}
	if AllowedPage("file:///etc/hosts", true) || !AllowedPage("file:///p/a.html", true) {
		t.Fatal("files only inside projects")
	}
	if AllowedPage("data:text/html,hi", true) || !AllowedPage("data:text/html,hi", false) {
		t.Fatal("data documents only in frames")
	}
	if !ExternalScheme("mailto:a@b.c") || ExternalScheme("https://a.b") {
		t.Fatal("external schemes")
	}
}

func TestSameProject(t *testing.T) {
	if !SameProject("p1", "p1") || SameProject("p1", "p2") || SameProject("p1", "") {
		t.Fatal("tabs belong to their project")
	}
	if !SameProject("", "home") || !SameProject(" ", "") {
		t.Fatal("no project is the home scope")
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
