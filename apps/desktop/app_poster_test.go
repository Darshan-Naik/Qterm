package main

import (
	"qterm/internal/notify"
	"sync"
	"testing"
)

// badgePoster records what it is asked, from any goroutine as the real one is.
type badgePoster struct {
	mu      sync.Mutex
	active  bool
	badge   int
	posted  []notify.Note
	removed []string
}

func (p *badgePoster) RequestAuth() {}

func (p *badgePoster) Post(n notify.Note) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.posted = append(p.posted, n)
}

func (p *badgePoster) sent() []notify.Note {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]notify.Note(nil), p.posted...)
}

func (p *badgePoster) Remove(ids ...string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.removed = append(p.removed, ids...)
}

func (p *badgePoster) SetBadge(n int) { p.mu.Lock(); defer p.mu.Unlock(); p.badge = n }

func (p *badgePoster) SetOnActivate(notify.ActivateHandler) {}

func (p *badgePoster) SetOnActiveChange(func()) {}

func (p *badgePoster) SetOnAnswer(notify.AnswerHandler) {}

func (p *badgePoster) AppActive() bool { return p.active }

func (p *badgePoster) BringToFront() {}

// needsAScreen skips a test of what the app shows on this computer itself, its
// banners and windows, in the engine that has none.
func needsAScreen(t *testing.T) {
	t.Helper()
	if hosted {
		t.Skip("the engine alone shows nothing")
	}
}
