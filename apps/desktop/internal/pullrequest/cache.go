package pullrequest

import (
	"strings"
	"sync"
	"time"
)

// cache keeps recent gh answers per key. A key being loaded is shared by every
// caller that asks meanwhile, so a burst of rows or panels costs one gh call.
// A failed load is handed to the callers that waited on it but not kept.
type cache struct {
	mu    sync.Mutex
	now   func() time.Time
	items map[string]*cacheEntry
}

type cacheEntry struct {
	val  any
	keep bool
	at   time.Time
	wait chan struct{}
}

func newCache() *cache {
	return &cache{now: time.Now, items: map[string]*cacheEntry{}}
}

// do returns the fresh value for key, or loads it. force skips a fresh value
// but still joins a load already running. load reports whether to keep it.
func (c *cache) do(key string, ttl time.Duration, force bool, load func() (any, bool)) any {
	c.mu.Lock()
	if e, ok := c.items[key]; ok {
		if e.wait != nil {
			wait := e.wait
			c.mu.Unlock()
			<-wait
			return e.val
		}
		if !force && e.keep && c.now().Sub(e.at) < ttl {
			v := e.val
			c.mu.Unlock()
			return v
		}
	}
	e := &cacheEntry{wait: make(chan struct{})}
	c.items[key] = e
	c.mu.Unlock()

	val, keep := load()

	c.mu.Lock()
	e.val, e.keep, e.at = val, keep, c.now()
	close(e.wait)
	e.wait = nil
	// Dropped when invalidated mid-load, or not worth keeping.
	if cur, ok := c.items[key]; ok && cur == e && !keep {
		delete(c.items, key)
	}
	c.mu.Unlock()
	return val
}

// peek returns a kept value whatever its age.
func (c *cache) peek(key string) (any, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.items[key]
	if !ok || e.wait != nil || !e.keep {
		return nil, false
	}
	return e.val, true
}

// drop forgets every key containing part.
func (c *cache) drop(part string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for k := range c.items {
		if strings.Contains(k, part) {
			delete(c.items, k)
		}
	}
}
