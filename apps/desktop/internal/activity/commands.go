package activity

import (
	"sync"
	"time"

	"qterm/internal/procs"
)

// Processes lets the tracker notice that a command an agent left running in a
// terminal is gone.
//
// One that finishes wakes the agent, whose next turn end says what is left.
// One the user stops doesn't, and no event says so either: the session would
// read as busy, and keep the machine awake, until it is next used. The
// processes do say. A chat needs none of this: its agent lists what it has
// running.
type Processes struct {
	List func() ([]procs.Proc, error)
	// Root is the process a session's terminal runs under.
	Root func(sessionID string) (pid int, ok bool)
}

const (
	commandCheckEvery = 15 * time.Second
	// startSlack covers process start times, only good to the second.
	startSlack = 2 * time.Second
)

type watched struct {
	// root tells a restarted terminal from the same one.
	root int
	// since is when the session's first background command started. Shells
	// older than that are something else, such as a tool server's wrapper.
	since time.Time
	// onlyShells: shells are all that is left. Other work has no process here
	// to look for.
	onlyShells bool
	// waiting: something was left running and hasn't been seen to end.
	waiting bool
}

// commandWatch looks at the machine's processes, on a slow clock, only while a
// command is known to have been left running.
type commandWatch struct {
	src     Processes
	onGone  func(sessionID string)
	mu      sync.Mutex
	watches map[string]*watched
	timer   *time.Timer
	closed  bool
}

func newCommandWatch(src Processes, onGone func(string)) *commandWatch {
	return &commandWatch{src: src, onGone: onGone, watches: map[string]*watched{}}
}

// follow takes every event of a session in a terminal, once it is applied.
// left is how many commands it has running after it.
func (w *commandWatch) follow(sessionID string, ev Event, left int) {
	switch ev.Kind {
	case SessionEnd:
		w.forget(sessionID)
	case ToolStart:
		if ev.BackgroundShell {
			w.started(sessionID, ev.At)
		}
	case TurnEnd, Interrupted, TurnFailed:
		w.mu.Lock()
		defer w.mu.Unlock()
		c := w.watches[sessionID]
		if c == nil {
			return
		}
		if ev.Tasks != nil {
			c.onlyShells = ev.Tasks.Shells >= left
		}
		c.waiting = left > 0 && c.onlyShells
		if c.waiting {
			w.scheduleLocked()
		}
	}
}

func (w *commandWatch) started(sessionID string, at time.Time) {
	root, ok := w.src.Root(sessionID)
	if !ok {
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if c := w.watches[sessionID]; c == nil || c.root != root {
		w.watches[sessionID] = &watched{root: root, since: at, onlyShells: true}
	}
}

func (w *commandWatch) forget(sessionID string) {
	w.mu.Lock()
	delete(w.watches, sessionID)
	w.mu.Unlock()
}

func (w *commandWatch) close() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.closed = true
	if w.timer != nil {
		w.timer.Stop()
		w.timer = nil
	}
}

func (w *commandWatch) scheduleLocked() {
	if w.timer == nil && !w.closed {
		w.timer = time.AfterFunc(commandCheckEvery, w.check)
	}
}

func (w *commandWatch) check() {
	all, err := w.src.List()
	var gone []string
	w.mu.Lock()
	w.timer = nil
	waiting := false
	for id, c := range w.watches {
		if !c.waiting {
			continue
		}
		if root, ok := w.src.Root(id); !ok || root != c.root {
			delete(w.watches, id)
			continue
		}
		// A listing that failed, or is missing the terminal itself, says nothing.
		if err != nil || !listed(all, c.root) || shellUnder(all, c.root, c.since) {
			waiting = true
			continue
		}
		c.waiting = false
		gone = append(gone, id)
	}
	if waiting {
		w.scheduleLocked()
	}
	w.mu.Unlock()
	for _, id := range gone {
		w.onGone(id)
	}
}

func listed(all []procs.Proc, pid int) bool {
	for _, p := range all {
		if p.PID == pid {
			return true
		}
	}
	return false
}

// shellUnder reports whether a shell that started since then runs under root.
// Agents run a command through a shell, which stays until it ends.
func shellUnder(all []procs.Proc, root int, since time.Time) bool {
	for _, p := range procs.Descendants(root, all) {
		if procs.IsShellName(p.Comm) && !p.Started.Before(since.Add(-startSlack)) {
			return true
		}
	}
	return false
}
