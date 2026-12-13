package pullrequest

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCacheSharesInFlightLoads(t *testing.T) {
	c := newCache()
	var loads atomic.Int32
	release := make(chan struct{})
	var wg sync.WaitGroup
	results := make([]any, 5)
	for i := range results {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			results[i] = c.do("k", time.Minute, false, func() (any, bool) {
				loads.Add(1)
				<-release
				return "v", true
			})
		}(i)
	}
	time.Sleep(20 * time.Millisecond)
	close(release)
	wg.Wait()
	if loads.Load() != 1 {
		t.Fatalf("loads = %d, want 1", loads.Load())
	}
	for _, r := range results {
		if r != "v" {
			t.Fatalf("got %v", r)
		}
	}
}

func TestCacheTTLForceAndFailures(t *testing.T) {
	c := newCache()
	now := time.Unix(0, 0)
	c.now = func() time.Time { return now }
	n := 0
	load := func() (any, bool) { n++; return n, true }
	c.do("k", time.Second, false, load)
	if v := c.do("k", time.Second, false, load); v != 1 {
		t.Fatalf("fresh value not reused: %v", v)
	}
	if v := c.do("k", time.Second, true, load); v != 2 {
		t.Fatalf("force did not reload: %v", v)
	}
	now = now.Add(2 * time.Second)
	if v := c.do("k", time.Second, false, load); v != 3 {
		t.Fatalf("stale value reused: %v", v)
	}
	fails := 0
	fail := func() (any, bool) { fails++; return "err", false }
	c.do("bad", time.Minute, false, fail)
	c.do("bad", time.Minute, false, fail)
	if fails != 2 {
		t.Fatalf("failed load was kept: %d", fails)
	}
	if _, ok := c.peek("bad"); ok {
		t.Fatal("peek returned a failed load")
	}
}

func TestCacheDropDuringLoadIsNotKept(t *testing.T) {
	c := newCache()
	started := make(chan struct{})
	release := make(chan struct{})
	done := make(chan struct{})
	go func() {
		c.do("detail|#7|/a", time.Minute, false, func() (any, bool) {
			close(started)
			<-release
			return "old", true
		})
		close(done)
	}()
	<-started
	c.drop("|#7|")
	close(release)
	<-done
	if _, ok := c.peek("detail|#7|/a"); ok {
		t.Fatal("a load invalidated mid-flight was kept")
	}
}
