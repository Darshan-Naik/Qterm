package browser

import "testing"

func TestNormalizeURL(t *testing.T) {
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

func TestCheckURLKeepsFilesInsideProjects(t *testing.T) {
	roots := []string{"/Users/me/proj", "/work/other/"}
	if _, err := CheckURL("file:///Users/me/proj/dist/index.html", roots); err != nil {
		t.Fatal(err)
	}
	if _, err := CheckURL("file:///work/other", roots); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{
		"file:///etc/passwd",
		"file:///Users/me/proj-evil/x.html",
		"file:///Users/me/proj/../secret.txt",
	} {
		if _, err := CheckURL(bad, roots); err == nil {
			t.Errorf("CheckURL(%q) should be refused", bad)
		}
	}
	if _, err := CheckURL("file:///Users/me/proj/x.html", nil); err == nil {
		t.Fatal("no projects means no files")
	}
	if u, err := CheckURL("https://example.com", nil); err != nil || u != "https://example.com" {
		t.Fatalf("web pages need no project: %q %v", u, err)
	}
}

func TestAllowedPage(t *testing.T) {
	roots := []string{"/p"}
	if !AllowedPage("https://a.b", roots, true) || !AllowedPage("about:blank", roots, true) {
		t.Fatal("web and blank pages are allowed")
	}
	if AllowedPage("file:///etc/hosts", roots, true) || !AllowedPage("file:///p/a.html", roots, true) {
		t.Fatal("files only inside projects")
	}
	if AllowedPage("data:text/html,hi", roots, true) || !AllowedPage("data:text/html,hi", roots, false) {
		t.Fatal("data documents only in frames")
	}
	if !ExternalScheme("mailto:a@b.c") || ExternalScheme("https://a.b") {
		t.Fatal("external schemes")
	}
}

func TestInScope(t *testing.T) {
	if !InScope("p1", "p1") || InScope("p1", "p2") || InScope("p1", "") {
		t.Fatal("tabs belong to their project")
	}
}

func TestScopedTab(t *testing.T) {
	m, _ := newTestManager()
	mine, _ := m.Open("p1", "a.com", true)
	theirs, _ := m.Open("p2", "b.com", true)
	if err := m.ScopedTab(mine.ID, "p1"); err != nil {
		t.Fatal(err)
	}
	if err := m.ScopedTab(theirs.ID, "p1"); err == nil {
		t.Fatal("another project's tab must be refused")
	}
	if err := m.ScopedTab("", "p1"); err == nil {
		t.Fatal("tab id required")
	}
	if err := m.ScopedTab("nope", "p1"); err == nil {
		t.Fatal("unknown tab")
	}
}
