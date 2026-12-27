package osc133

import (
	"sync"
	"time"

	"qterm/internal/ansitext"
)

const maxOutput = 256 << 10 // 256 KiB of last command output

// Result is the most recent finished command for a session.
type Result struct {
	Output   string
	ExitCode int
	Duration time.Duration
	EndedAt  time.Time
}

// DoneFunc is called after Feed returns when a command ends.
type DoneFunc func(sessionID string, res Result)

// RunningFunc is called after Feed returns when a session starts or stops
// running a command.
type RunningFunc func(sessionID string, running bool)

// Tracker keeps per-session OSC 133 state and last output.
type Tracker struct {
	mu    sync.RWMutex
	sess  map[string]*session
	onEnd DoneFunc
	onRun RunningFunc
}

type session struct {
	mu          sync.Mutex
	parser      Parser
	running     bool
	started     time.Time
	out         []byte
	last        Result
	hasLast     bool
	sawPrompt   bool // OSC 133;A, the shell is waiting at a prompt
	everCommand bool // OSC 133;C, a command has been started
}

func NewTracker(onEnd DoneFunc) *Tracker {
	return &Tracker{sess: make(map[string]*session), onEnd: onEnd}
}

// OnRunning sets who hears that a command started or ended. Set it before
// the first Feed.
func (t *Tracker) OnRunning(fn RunningFunc) { t.onRun = fn }

func (t *Tracker) getOrCreate(sessionID string) *session {
	t.mu.RLock()
	s := t.sess[sessionID]
	t.mu.RUnlock()
	if s != nil {
		return s
	}
	t.mu.Lock()
	s = t.sess[sessionID]
	if s == nil {
		s = &session{}
		t.sess[sessionID] = s
	}
	t.mu.Unlock()
	return s
}

func (t *Tracker) Feed(sessionID string, chunk []byte) {
	if sessionID == "" || len(chunk) == 0 {
		return
	}
	s := t.getOrCreate(sessionID)

	s.mu.Lock()
	wasRunning := s.running
	data, events := s.parser.Feed(chunk)
	var done []Result
	now := time.Now()
	cursor := 0
	for _, ev := range events {
		if s.running && ev.Start > cursor {
			s.out = appendCapped(s.out, data[cursor:ev.Start])
		}
		switch ev.Kind {
		case KindPromptStart:
			s.sawPrompt = true
			cursor = ev.End
		case KindOutputStart:
			s.running = true
			s.everCommand = true
			s.started = now
			s.out = s.out[:0]
			cursor = ev.End
		case KindCommandEnd:
			if s.running {
				tail := s.out
				if len(tail) > maxOutput {
					tail = tail[len(tail)-maxOutput:]
				}
				res := Result{
					Output:   ansitext.Plain(tail),
					ExitCode: ev.ExitCode,
					Duration: now.Sub(s.started),
					EndedAt:  now,
				}
				s.last = res
				s.hasLast = true
				s.running = false
				s.out = s.out[:0]
				done = append(done, res)
			}
			cursor = ev.End
		default:
			cursor = ev.End
		}
	}
	if s.running && cursor < len(data) {
		s.out = appendCapped(s.out, data[cursor:])
	}
	running := s.running
	s.mu.Unlock()

	if t.onRun != nil && running != wasRunning {
		t.onRun(sessionID, running)
	}
	if t.onEnd != nil {
		for _, res := range done {
			t.onEnd(sessionID, res)
		}
	}
}

// appendCapped keeps at least the last maxOutput bytes using amortized 2x trim
// so steady-state streaming stays O(chunk) instead of copying 256 KiB per write.
func appendCapped(dst, add []byte) []byte {
	if len(add) >= maxOutput {
		return append(dst[:0], add[len(add)-maxOutput:]...)
	}
	dst = append(dst, add...)
	if len(dst) > maxOutput*2 {
		n := copy(dst, dst[len(dst)-maxOutput:])
		dst = dst[:n]
	}
	return dst
}

func (t *Tracker) Last(sessionID string) (Result, bool) {
	t.mu.RLock()
	s := t.sess[sessionID]
	t.mu.RUnlock()
	if s == nil {
		return Result{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.hasLast {
		return Result{}, false
	}
	return s.last, true
}

// AtOpeningPrompt reports that the shell has drawn a prompt and no command
// has been started. A new session sits here, prompt and all.
func (t *Tracker) AtOpeningPrompt(sessionID string) bool {
	t.mu.RLock()
	s := t.sess[sessionID]
	t.mu.RUnlock()
	if s == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.sawPrompt && !s.everCommand
}

// Running reports whether a command is running in the session's shell.
func (t *Tracker) Running(sessionID string) bool {
	t.mu.RLock()
	s := t.sess[sessionID]
	t.mu.RUnlock()
	if s == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.running
}

func (t *Tracker) Remove(sessionID string) {
	t.mu.Lock()
	delete(t.sess, sessionID)
	t.mu.Unlock()
}
