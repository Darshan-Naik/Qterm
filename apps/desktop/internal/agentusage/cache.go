package agentusage

import (
	"sync"
	"time"
)

const liveLimitsTTL = 60 * time.Second

type limitsEntry struct {
	val  *Limits
	at   time.Time
	wait chan struct{}
}

type limitsCache struct {
	mu    sync.Mutex
	items map[string]*limitsEntry
}

var liveLimits = &limitsCache{items: map[string]*limitsEntry{}}

// get returns a cached live-limit snapshot when fresh, shares any in-flight
// CLI probe across concurrent callers, and skips the TTL when force is true.
func (c *limitsCache) get(key string, force bool, load func() *Limits) *Limits {
	return c.getTTL(key, liveLimitsTTL, force, load)
}

// getTTL is get with a per-probe freshness window, for probes that spawn a
// CLI and should run rarely on background ticks.
func (c *limitsCache) getTTL(key string, ttl time.Duration, force bool, load func() *Limits) *Limits {
	c.mu.Lock()
	if e, ok := c.items[key]; ok {
		if e.wait != nil {
			wait := e.wait
			c.mu.Unlock()
			<-wait
			return e.val
		}
		if !force && e.val != nil && time.Since(e.at) < ttl {
			v := e.val
			c.mu.Unlock()
			return v
		}
	}
	e := &limitsEntry{wait: make(chan struct{})}
	c.items[key] = e
	c.mu.Unlock()

	val := load()

	c.mu.Lock()
	e.val = val
	e.at = time.Now()
	close(e.wait)
	e.wait = nil
	if val == nil {
		if cur, ok := c.items[key]; ok && cur == e {
			delete(c.items, key)
		}
	}
	c.mu.Unlock()
	return val
}

// ResetLiveLimitsCache clears cached live limit probes (used by forced refresh & tests).
func ResetLiveLimitsCache() {
	liveLimits.mu.Lock()
	for k, e := range liveLimits.items {
		if e.wait == nil {
			delete(liveLimits.items, k)
		}
	}
	liveLimits.mu.Unlock()
}

// WarmTranscripts pre-populates the file-derived transcript caches without
// invoking any external CLI subprocesses.
func WarmTranscripts() {
	var dummy Report
	if home, err := userHomeDir(); err == nil {
		scanTranscripts(&dummy, home+"/.claude/projects")
		scanCodexSessions(&dummy, home+"/.codex/sessions")
		scanAntigravityBrain(&dummy, home+"/.gemini/antigravity-cli/brain")
	}
}
