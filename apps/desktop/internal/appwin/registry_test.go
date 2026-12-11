package appwin

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestWindowNames(t *testing.T) {
	names := []string{Main, Review, Prompt, BrowserPrefix}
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
