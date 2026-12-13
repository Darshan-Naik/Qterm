package filecache

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCacheHitInvalidateAndEvict(t *testing.T) {
	dir := t.TempDir()
	p1 := filepath.Join(dir, "a.txt")
	p2 := filepath.Join(dir, "b.txt")
	p3 := filepath.Join(dir, "c.txt")
	for _, p := range []string{p1, p2, p3} {
		if err := os.WriteFile(p, []byte("v1"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	c := New[string](2)
	calls := 0
	read := func(p string) (string, bool) {
		calls++
		b, err := os.ReadFile(p)
		if err != nil {
			return "", false
		}
		return string(b), true
	}

	v, _, ok := c.Get(p1, func() (string, bool) { return read(p1) })
	if !ok || v != "v1" || calls != 1 {
		t.Fatalf("first get: ok=%v v=%q calls=%d", ok, v, calls)
	}
	// Second read hits cache.
	v, _, ok = c.Get(p1, func() (string, bool) { return read(p1) })
	if !ok || v != "v1" || calls != 1 {
		t.Fatalf("second get should hit cache: ok=%v v=%q calls=%d", ok, v, calls)
	}
	// Modifying content/mtime invalidates.
	if err := os.WriteFile(p1, []byte("v2-longer"), 0o644); err != nil {
		t.Fatal(err)
	}
	future := time.Now().Add(2 * time.Second)
	_ = os.Chtimes(p1, future, future)
	v, _, ok = c.Get(p1, func() (string, bool) { return read(p1) })
	if !ok || v != "v2-longer" || calls != 2 {
		t.Fatalf("modified get: ok=%v v=%q calls=%d", ok, v, calls)
	}

	// Fill capacity (2) and trigger LRU eviction of oldest (p1 after p2 & p3).
	_, _, _ = c.Get(p2, func() (string, bool) { return read(p2) })
	_, _, _ = c.Get(p3, func() (string, bool) { return read(p3) })
	if calls != 4 {
		t.Fatalf("expected 4 calls, got %d", calls)
	}
	// p1 was evicted, so reading it again recomputes.
	_, _, _ = c.Get(p1, func() (string, bool) { return read(p1) })
	if calls != 5 {
		t.Fatalf("expected evicted p1 to recompute, calls=%d", calls)
	}

	// Missing file returns ok=false.
	if _, _, ok := c.Get(filepath.Join(dir, "missing.txt"), func() (string, bool) { return read(p1) }); ok {
		t.Fatalf("missing file should return ok=false")
	}
}
