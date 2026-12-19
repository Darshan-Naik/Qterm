package agentupdate

import (
	"context"
	"strings"
	"sync"
	"time"
)

// Newest-version answers are cached per source: an hour when found, a minute
// when not, so a network blip recovers quickly without hammering registries.
// Callers asking for the same key share one lookup. The last answer found is
// kept past expiry so an offline background check doesn't hide a known
// update; checks around an update opt out of that.
const (
	latestFoundTTL   = time.Hour
	latestMissingTTL = time.Minute
)

type latestEntry struct {
	version string
	expires time.Time
	wait    chan struct{} // non-nil while a lookup runs
}

type latestCache struct {
	mu        sync.Mutex
	entries   map[string]*latestEntry
	lastKnown map[string]string
	now       func() time.Time
}

func newLatestCache() *latestCache {
	return &latestCache{entries: map[string]*latestEntry{}, lastKnown: map[string]string{}, now: time.Now}
}

// lookup returns key's newest version, asking fetch when the cached answer is
// missing, expired, or fresh is set.
func (c *latestCache) lookup(ctx context.Context, key string, fetch func(context.Context) string, fresh, stale bool) string {
	c.mu.Lock()
	if e, ok := c.entries[key]; ok && !fresh {
		if e.wait != nil {
			wait := e.wait
			c.mu.Unlock()
			<-wait
			return c.answer(key, stale)
		}
		if e.expires.After(c.now()) {
			v := e.version
			if v == "" && stale {
				v = c.lastKnown[key]
			}
			c.mu.Unlock()
			return v
		}
	}
	e := &latestEntry{wait: make(chan struct{})}
	c.entries[key] = e
	c.mu.Unlock()

	v := strings.TrimSpace(fetch(ctx))

	c.mu.Lock()
	ttl := latestMissingTTL
	if v != "" {
		ttl = latestFoundTTL
		c.lastKnown[key] = v
	}
	e.version, e.expires = v, c.now().Add(ttl)
	close(e.wait)
	e.wait = nil
	if v == "" && stale {
		v = c.lastKnown[key]
	}
	c.mu.Unlock()
	return v
}

func (c *latestCache) answer(key string, stale bool) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	v := ""
	if e, ok := c.entries[key]; ok {
		v = e.version
	}
	if v == "" && stale {
		v = c.lastKnown[key]
	}
	return v
}

func (c *latestCache) invalidate(key string) {
	c.mu.Lock()
	if e, ok := c.entries[key]; ok && e.wait == nil {
		delete(c.entries, key)
	}
	c.mu.Unlock()
}

func (c *latestCache) invalidateAll() {
	c.mu.Lock()
	for k, e := range c.entries {
		if e.wait == nil {
			delete(c.entries, k)
		}
	}
	c.mu.Unlock()
}
