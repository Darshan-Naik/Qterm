package pty

import (
	"io"
	"strings"
	"sync"
	"time"
)

var (
	// Agent TUIs read a CR that arrives in the same chunk as text as part of
	// the text, so Enter is its own write a beat after the prompt.
	submitDelay = 150 * time.Millisecond
	// How often a prompt waiting on a draft that can't be replayed checks
	// whether the user has sent or cleared it.
	draftPoll = 250 * time.Millisecond
)

// inputGate sits between a session's PTY and everyone typing into it. The
// user's keystrokes keep a Draft of their unsent input; prompts the app types
// for someone else wait their turn, one at a time, and go in around it.
type inputGate struct {
	mu         sync.Mutex
	draft      Draft
	injecting  bool
	held       []byte
	queue      []string
	delivering bool
}

func newInputGate() inputGate { return inputGate{draft: newDraft()} }

// userInput is the user's own typing: folded into the draft and written, or
// held while a prompt is going in so it can't land in the middle of it.
func (g *inputGate) userInput(data []byte, write func([]byte) error) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.injecting {
		g.held = append(g.held, data...)
		return nil
	}
	g.draft.Apply(data)
	return write(data)
}

// submit queues a prompt; the first one starts the delivery loop.
func (g *inputGate) submit(text string, write func([]byte) error, alive func() bool) {
	g.mu.Lock()
	g.queue = append(g.queue, text)
	if g.delivering {
		g.mu.Unlock()
		return
	}
	g.delivering = true
	g.mu.Unlock()
	go g.run(write, alive)
}

func (g *inputGate) run(write func([]byte) error, alive func() bool) {
	for {
		g.mu.Lock()
		if len(g.queue) == 0 || !alive() {
			g.queue = nil
			g.delivering = false
			g.mu.Unlock()
			return
		}
		text := g.queue[0]
		g.queue = g.queue[1:]
		g.mu.Unlock()
		g.deliver(text, write, alive)
	}
}

// deliver erases a replayable draft, types the prompt, presses Enter, and
// types the draft back. A draft that can't be replayed holds the prompt
// until the user sends or clears it.
func (g *inputGate) deliver(text string, write func([]byte) error, alive func() bool) {
	var draft string
	var erase []byte
	for {
		g.mu.Lock()
		if g.draft.Known() {
			g.injecting = true
			draft = g.draft.Text()
			erase = g.draft.EraseSequence()
			g.mu.Unlock()
			break
		}
		g.mu.Unlock()
		if !alive() {
			return
		}
		time.Sleep(draftPoll)
	}
	defer func() {
		g.mu.Lock()
		g.injecting = false
		held := g.held
		g.held = nil
		if len(held) > 0 {
			g.draft.Apply(held)
			_ = write(held)
		}
		g.mu.Unlock()
	}()
	step := func(data []byte) bool {
		if !alive() {
			return false
		}
		return write(data) == nil
	}
	if draft != "" {
		if !step(erase) {
			return
		}
		time.Sleep(submitDelay)
	}
	if !step([]byte(text)) {
		return
	}
	time.Sleep(submitDelay)
	if !step([]byte{'\r'}) {
		return
	}
	if draft != "" {
		time.Sleep(submitDelay)
		step([]byte(draft))
	}
}

// PromptText is a prompt as it should be typed into an agent's terminal: a
// line break would send it early, so a multi-line prompt goes in as one
// bracketed paste.
func PromptText(prompt string) string {
	prompt = strings.ReplaceAll(prompt, "\r\n", "\n")
	if !strings.ContainsAny(prompt, "\r\n") {
		return prompt
	}
	return pasteStart + prompt + pasteEnd
}

// WriteInput writes the user's own keystrokes, keeping track of their
// unsent draft. Everything typed on someone else's behalf goes through
// SubmitPrompt (prompts) or Write (raw control bytes).
func (m *Manager) WriteInput(id string, data []byte) error {
	m.mu.RLock()
	sess, ok := m.sessions[id]
	m.mu.RUnlock()
	if !ok {
		return nil
	}
	return sess.gate.userInput(data, sess.writeQuiet)
}

// SubmitPrompt types a prompt into the session's agent and sends it without
// disturbing what the user is typing there. Returns once queued; prompts go
// in one at a time, in order.
func (m *Manager) SubmitPrompt(id, text string) error {
	m.mu.RLock()
	sess, ok := m.sessions[id]
	m.mu.RUnlock()
	if !ok {
		return io.ErrClosedPipe
	}
	sess.gate.submit(text, sess.write, sess.alive)
	return nil
}

// HasDraft reports whether the user has typed something there and not sent it.
// A draft that can't be followed (the cursor moved, a multi-line paste) counts.
func (m *Manager) HasDraft(id string) bool {
	sess, ok := m.Get(id)
	if !ok {
		return false
	}
	sess.gate.mu.Lock()
	defer sess.gate.mu.Unlock()
	return !sess.gate.draft.Known() || sess.gate.draft.Text() != ""
}

func (s *Session) write(data []byte) error {
	term := s.openTerm()
	if term == nil {
		return io.ErrClosedPipe
	}
	_, err := term.Write(data)
	return err
}

func (s *Session) alive() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return !s.closed
}
