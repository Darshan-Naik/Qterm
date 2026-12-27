package main

import (
	"sync"
	"time"
)

// pluginGateWait is the longest a session waits for its agent's plugin. Past
// it the agent starts with what is there.
const pluginGateWait = 45 * time.Second

// pluginGate holds an agent's sessions while its plugin is brought up to this
// build after an app update. That runs the agent's own CLI, for seconds each,
// so the window and every other agent go ahead meanwhile.
type pluginGate struct {
	decided chan struct{} // closed once busy says which are being updated

	mu   sync.Mutex
	busy map[string]chan struct{}
}

func newPluginGate() *pluginGate { return &pluginGate{decided: make(chan struct{})} }

// hold names the agents being updated, and lets everyone else through.
func (g *pluginGate) hold(ids []string) {
	g.mu.Lock()
	g.busy = make(map[string]chan struct{}, len(ids))
	for _, id := range ids {
		g.busy[id] = make(chan struct{})
	}
	g.mu.Unlock()
	close(g.decided)
}

func (g *pluginGate) release(id string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if ch, ok := g.busy[id]; ok {
		delete(g.busy, id)
		close(ch)
	}
}

// wait returns once the agent's plugin is current. It never blocks for one
// that isn't being updated.
func (g *pluginGate) wait(id string, atMost time.Duration) {
	if g == nil {
		return
	}
	late := time.NewTimer(atMost)
	defer late.Stop()
	select {
	case <-g.decided:
	case <-late.C:
		return
	}
	g.mu.Lock()
	ch := g.busy[id]
	g.mu.Unlock()
	if ch == nil {
		return
	}
	select {
	case <-ch:
	case <-late.C:
	}
}
