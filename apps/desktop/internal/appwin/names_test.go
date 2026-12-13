package appwin

import "testing"

func TestBrowserTabNames(t *testing.T) {
	if BrowserTab("") != "" {
		t.Fatal("empty tab")
	}
	name := BrowserTab("abc")
	if name != BrowserPrefix+"abc" {
		t.Fatalf("got %q", name)
	}
	id, ok := ParseBrowserTab(name)
	if !ok || id != "abc" {
		t.Fatalf("parse %q %v", id, ok)
	}
	if _, ok := ParseBrowserTab("main"); ok {
		t.Fatal("main is not a browser tab")
	}
}
