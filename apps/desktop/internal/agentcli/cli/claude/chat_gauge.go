package claude

import "sync"

// How full the conversation is, kept in step with it: updated live from each
// reply's token usage mid-turn, reset on compaction, and re-read on start,
// on going idle, on a model change and at each turn's end. A sequence number
// keeps a slow reading from overwriting a newer one (or a reset after
// compaction).
type contextGauge struct {
	mu  sync.Mutex
	seq int64
	max int
	// The model the window was measured for: another can have another size.
	model string
	// The reply a reading was last asked for, so one reply asks only once.
	askedFor string
}

func (g *contextGauge) next() int64 {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.seq++
	return g.seq
}

// take records a reading taken as seq; false when a newer one is already in.
func (g *contextGauge) take(max int, seq int64) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if seq < g.seq || max <= 0 {
		return false
	}
	g.seq = seq
	g.max = max
	return true
}

func (g *contextGauge) known() int {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.max
}

// forget drops the known window size: the model changed, and with it maybe
// the size.
func (g *contextGauge) forget(model string) {
	g.mu.Lock()
	g.max = 0
	g.model = model
	g.mu.Unlock()
}

// applyContext reports a reading taken as seq, unless a newer one landed.
func (c *connection) applyContext(used, max int, seq int64) {
	if !c.gauge.take(max, seq) {
		return
	}
	if used < 0 {
		used = 0
	}
	c.host.SetContext(used, max)
}

// noteUsage keeps the ring live mid-turn from a reply's token usage. Runs on
// the reader goroutine, so any re-read goes off it.
func (c *connection) noteUsage(messageID, model string, usage jsonObj) {
	if model == "" || model == syntheticModel {
		return
	}
	input := intOf(usage["input_tokens"]) + intOf(usage["cache_creation_input_tokens"]) +
		intOf(usage["cache_read_input_tokens"])
	used := input + intOf(usage["output_tokens"])
	g := &c.gauge
	g.mu.Lock()
	switch {
	case g.model != "" && model != g.model:
		// The answering model changed (a switch, or a fallback), so the
		// window may have too.
		g.model = model
		g.max = 0
		g.askedFor = messageID
		g.mu.Unlock()
		go c.refreshContext()
	case input > 0 && g.max > 0:
		max := g.max
		g.seq++
		seq := g.seq
		g.mu.Unlock()
		c.applyContext(used, max, seq)
	case input > 0 && messageID != g.askedFor:
		g.askedFor = messageID
		g.mu.Unlock()
		go c.refreshContext()
	default:
		g.mu.Unlock()
	}
}

// compacted resets the ring right away after a summary (auto-compaction runs
// mid-turn), then reads it afresh.
func (c *connection) compacted(after int, ok bool) {
	if max := c.gauge.known(); ok && max > 0 {
		c.applyContext(after, max, c.gauge.next())
	}
	go c.refreshContext()
}

// modelStarted is the model a turn starts on: a different one drops the
// known window size before the re-read.
func (c *connection) modelStarted(model string) {
	g := &c.gauge
	g.mu.Lock()
	changed := model != "" && model != g.model
	g.mu.Unlock()
	if changed {
		g.forget(model)
	}
	go c.refreshContext()
}
