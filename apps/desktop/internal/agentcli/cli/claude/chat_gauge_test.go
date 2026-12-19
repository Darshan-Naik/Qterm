package claude

import (
	"testing"
	"time"
)

func (h *fakeHost) ctx() (int, int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.ctxUsed, h.ctxMax
}

func waitCtx(t *testing.T, h *fakeHost, used, max int) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if u, m := h.ctx(); u == used && m == max {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	u, m := h.ctx()
	t.Fatalf("context = %d/%d, want %d/%d", u, m, used, max)
}

func TestContextRingFollowsTheConversation(t *testing.T) {
	h := newHarness(t)
	h.replies["get_context_usage"] = jsonObj{"totalTokens": 1000, "maxTokens": 200000}
	h.line(jsonObj{"type": "system", "subtype": "init", "model": "claude-x"})
	waitCtx(t, h.host, 1000, 200000)

	// Each reply's usage moves the ring mid-turn, with no re-read.
	h.replies["get_context_usage"] = jsonObj{"totalTokens": 1, "maxTokens": 200000}
	h.line(jsonObj{"type": "assistant", "uuid": "a1", "message": jsonObj{
		"id": "m1", "model": "claude-x", "content": []any{},
		"usage": jsonObj{"input_tokens": 10, "cache_read_input_tokens": 4000, "output_tokens": 90},
	}})
	waitCtx(t, h.host, 4100, 200000)

	// A summary resets it at once.
	h.replies["get_context_usage"] = jsonObj{"totalTokens": 900, "maxTokens": 200000}
	h.line(jsonObj{"type": "system", "subtype": "compact_boundary", "compact_metadata": jsonObj{
		"pre_tokens": 4100, "post_tokens": 800,
	}})
	waitCtx(t, h.host, 900, 200000)

	// A slow reading taken before a newer one doesn't overwrite it.
	stale := h.c.gauge.next()
	h.c.applyContext(50, 200000, h.c.gauge.next())
	h.c.applyContext(7, 200000, stale)
	waitCtx(t, h.host, 50, 200000)
}
