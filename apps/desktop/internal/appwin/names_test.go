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

func TestIsOverlay(t *testing.T) {
	for _, name := range []string{Prompt, BotMenu, BotPicker, BotBubble("a"), BotChat("a"), BotNote("a"), Notch("1")} {
		if !IsOverlay(name) {
			t.Errorf("%q floats over other apps", name)
		}
	}
	for _, name := range []string{Main, Review, Session, BrowserTab("a"), Extension("a", "b")} {
		if IsOverlay(name) {
			t.Errorf("%q is a window to work in", name)
		}
	}
}
