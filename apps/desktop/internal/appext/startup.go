package appext

import (
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Whether the last launch got as far as a working window. A file is there
// from the start of a launch until its window has been up for a while; one
// still there at the next launch means that start was cut short, or never
// drew.

const startupStable = 10 * time.Second

type startupCheck struct {
	path   string
	stable time.Duration

	mu        sync.Mutex
	startedAt time.Time
	timer     *time.Timer
}

func newStartupCheck(dataDir string) *startupCheck {
	return &startupCheck{path: filepath.Join(dataDir, "extensions-starting"), stable: startupStable}
}

func (s *startupCheck) clear() { _ = os.Remove(s.path) }

// begin marks this launch as under way. True when the last one with
// extensions on didn't make it. watch false: nothing of an extension's is
// about to load, so this one isn't marked.
func (s *startupCheck) begin(watch bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.startedAt = time.Now()
	if !watch {
		s.clear()
		return false
	}
	_, err := os.Stat(s.path)
	failed := err == nil
	_ = os.WriteFile(s.path, nil, 0o644)
	return failed
}

// ready: the main window has drawn. Not cleared at once, since a script can
// still take the app down in its first seconds.
func (s *startupCheck) ready() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.timer == nil {
		s.timer = time.AfterFunc(s.stable, s.clear)
	}
}

// end is a quit of the user's own. However early, it isn't a failed start,
// unless they waited for a window that never drew.
func (s *startupCheck) end() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.timer != nil {
		s.timer.Stop()
	}
	if s.timer != nil || time.Since(s.startedAt) < s.stable {
		s.clear()
	}
}
