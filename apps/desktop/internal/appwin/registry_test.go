//go:build !engine

package appwin

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestWindowNames(t *testing.T) {
	names := []string{Main, Review, Diff, Browser, Session, Prompt, BotBubble("a"), BotChat("a"), BrowserTab("t1")}
	seen := map[string]struct{}{}
	for _, n := range names {
		if n == "" {
			t.Fatalf("window name must not be empty")
		}
		if _, ok := seen[n]; ok {
			t.Fatalf("duplicate window name %q", n)
		}
		seen[n] = struct{}{}
	}
	if BrowserTab("t1") != BrowserPrefix+"t1" {
		t.Fatal("BrowserTab naming")
	}
}

func TestBotWindowNames(t *testing.T) {
	if got := BotBubble(" scout "); got != BotBubblePrefix+"scout" {
		t.Fatalf("BotBubble: %q", got)
	}
	if got := BotChat("scout"); got != BotChatPrefix+"scout" {
		t.Fatalf("BotChat: %q", got)
	}
	id, ok := ParseBotBubbleID(BotBubble("x1"))
	if !ok || id != "x1" {
		t.Fatalf("ParseBotBubbleID: %q %v", id, ok)
	}
	id, ok = ParseBotChatID(BotChat("x1"))
	if !ok || id != "x1" {
		t.Fatalf("ParseBotChatID: %q %v", id, ok)
	}
	if _, ok := ParseBotBubbleID(Main); ok {
		t.Fatal("main is not a bubble name")
	}
}

func TestNewRequiresApp(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("expected panic for nil app")
		}
	}()
	_ = New(nil)
}

func TestEnsureRequiresName(t *testing.T) {
	r := &Registry{}
	_, err := r.Ensure(application.WebviewWindowOptions{})
	if err == nil {
		t.Fatal("expected error for empty name")
	}
}

func TestGetNilSafe(t *testing.T) {
	var r *Registry
	if _, ok := r.Get(Main); ok {
		t.Fatal("nil registry should miss")
	}
	r = &Registry{}
	if _, ok := r.Get(""); ok {
		t.Fatal("empty name should miss")
	}
}
