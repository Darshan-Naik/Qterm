package activity

import (
	"context"
	"sort"
	"sync"
	"time"
)

// Chat is what the chat engine knows first-hand about a session in the chat
// view. For one of those it is believed over the events, which only add news
// (a turn ended, was it seen) on top.
type Chat struct {
	Working   bool
	Approvals int
	// Agents and Commands are what the agent lists as running.
	Agents, Commands int
	Tool             string
	Doing            Status
	// Queued: it will carry on without anyone asking (messages waiting, or a
	// turn waiting for a usage limit to reset). Only held in memory.
	Queued bool
}

// Sources answer what events can't. They are called with the tracker's lock
// held, so none may call back into it or wait on anything slow. Nil ones answer "no".
type Sources struct {
	// TerminalUp reports whether the session's terminal is running.
	TerminalUp func(sessionID string) bool
	// Draft reports whether the user has typed something there and not sent it.
	Draft func(sessionID string) bool
	// Chat is the session's chat; ok is false when it runs in a terminal.
	Chat func(sessionID string) (c Chat, ok bool)
	// Processes notices commands that end without the agent saying so.
	Processes Processes
}

// Change is one session's state moving.
type Change struct {
	Before, After State
}

// Tracker holds what every session's agent is doing. Safe for concurrent use.
type Tracker struct {
	src Sources
	now func() time.Time

	mu      sync.Mutex
	entries map[string]*entry
	watch   *commandWatch

	// Changes are handed out in order, by whichever goroutine finds nobody
	// else doing it, so listeners need no goroutine and never race.
	pending    []Change
	delivering bool
	listeners  map[int]func(Change)
	nextID     int
	// wakes are closed at a session's next report, for Wait.
	wakes map[string]chan struct{}
}

// New returns a tracker asking src.
func New(src Sources) *Tracker {
	t := &Tracker{src: src, now: time.Now, entries: map[string]*entry{}, listeners: map[int]func(Change){}, wakes: map[string]chan struct{}{}}
	if src.Processes.List != nil && src.Processes.Root != nil {
		t.watch = newCommandWatch(src.Processes, t.commandsGone)
	}
	return t
}

// Close stops anything still running on the tracker's behalf.
func (t *Tracker) Close() {
	if t != nil && t.watch != nil {
		t.watch.close()
	}
}

// ── Reports ──

// Apply takes an agent's event.
func (t *Tracker) Apply(sessionID string, ev Event) {
	if t == nil || sessionID == "" || ev.Kind == "" {
		return
	}
	if ev.At.IsZero() {
		ev.At = t.now()
	}
	t.mu.Lock()
	e := t.entries[sessionID]
	if e == nil {
		e = &entry{}
		t.entries[sessionID] = e
	}
	chat, isChat := t.chat(sessionID)
	if isChat {
		e.syncChat(chat)
		// Its own list of what is running, not a hook's count or a guess.
		ev.Tasks = &Tasks{Total: chat.Agents + chat.Commands, Agents: chat.Agents, Shells: chat.Commands}
	}
	// A turn's end that arrives once the next is under way is old news.
	if late := isChat && (ev.Kind == TurnEnd || ev.Kind == Interrupted) && chat.Working; !late {
		e.apply(ev)
	}
	t.publishLocked(sessionID, e)
	left := e.commands
	t.mu.Unlock()
	if t.watch != nil && !isChat {
		t.watch.follow(sessionID, ev, left)
	}
	t.deliver()
}

// Touch looks at a session again after something the sources answer changed:
// its chat moved, its terminal went.
func (t *Tracker) Touch(sessionID string) {
	if t == nil || sessionID == "" {
		return
	}
	t.mu.Lock()
	chat, isChat := t.chat(sessionID)
	e := t.entries[sessionID]
	if e == nil && isChat {
		e = &entry{}
		t.entries[sessionID] = e
	}
	// A turn that just began or ended is passed on by its own event, which
	// says how: without it, one that finished would first read as at rest.
	if turning := isChat && e.turn != chat.Working; e == nil || turning {
		t.wakeLocked(sessionID)
		t.mu.Unlock()
		return
	}
	t.publishLocked(sessionID, e)
	t.mu.Unlock()
	t.deliver()
}

// Seen: the user looked at the session, so a finished turn, or something there
// asking to be looked at, is no longer news. A question stays up until it is
// answered.
func (t *Tracker) Seen(sessionID string) {
	t.edit(sessionID, func(e *entry) {
		e.unread = false
		if !e.blocked {
			e.unblock()
		}
	})
}

// Typed: the user typed into the session's terminal, which answers whatever
// asked for them there. Some agents never report an answer, a refused
// permission least of all.
func (t *Tracker) Typed(sessionID string) {
	t.edit(sessionID, func(e *entry) {
		e.unblock()
		e.unread = false
	})
}

// Forget drops a session: it closed, or its agent was ended for good.
func (t *Tracker) Forget(sessionID string) {
	if t == nil {
		return
	}
	if t.watch != nil {
		t.watch.forget(sessionID)
	}
	t.edit(sessionID, func(e *entry) { *e = entry{published: e.published, since: e.since} })
	t.mu.Lock()
	delete(t.entries, sessionID)
	t.mu.Unlock()
}

// commandsGone: everything the session left running has ended.
func (t *Tracker) commandsGone(sessionID string) {
	t.edit(sessionID, (*entry).commandsGone)
}

func (t *Tracker) edit(sessionID string, change func(*entry)) {
	if t == nil {
		return
	}
	t.mu.Lock()
	e := t.entries[sessionID]
	if e == nil {
		t.mu.Unlock()
		return
	}
	change(e)
	t.publishLocked(sessionID, e)
	t.mu.Unlock()
	t.deliver()
}

// ── Questions ──

// State is what one session's agent is doing. Unknown sessions are idle.
func (t *Tracker) State(sessionID string) State {
	if t == nil {
		return State{SessionID: sessionID, Status: StatusNone}
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.stateLocked(sessionID)
}

// Snapshot is every session anything is known about, the latest to change
// first.
func (t *Tracker) Snapshot() []State {
	if t == nil {
		return nil
	}
	t.mu.Lock()
	out := make([]State, 0, len(t.entries))
	for id, e := range t.entries {
		out = append(out, t.look(id, e))
	}
	t.mu.Unlock()
	sort.Slice(out, func(i, j int) bool {
		if out[i].Since != out[j].Since {
			return out[i].Since > out[j].Since
		}
		return out[i].SessionID < out[j].SessionID
	})
	return out
}

// AnyAtWork reports whether anything would be cut short if the machine slept
// now. See State.AtWork.
func (t *Tracker) AnyAtWork() bool {
	if t == nil {
		return false
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	for id, e := range t.entries {
		if t.look(id, e).AtWork() {
			return true
		}
	}
	return false
}

// Unfinished reports whether closing the app now would cost the session
// something: work under way, a question not answered, or words not sent. A
// session at rest has none of these and carries on from its transcript.
func (t *Tracker) Unfinished(sessionID string) bool {
	if t == nil {
		return false
	}
	t.mu.Lock()
	s := t.stateLocked(sessionID)
	chat, isChat := t.chat(sessionID)
	t.mu.Unlock()
	if s.Busy() || s.Background() {
		return true
	}
	if isChat {
		return chat.Queued
	}
	// Asked without the lock: it waits for a write to the terminal in progress.
	return s.Alive && t.src.Draft != nil && t.src.Draft(sessionID)
}

// Wait blocks until done accepts the session's state, looking again whenever
// anything is reported about it. ok is false when ctx ended first.
func (t *Tracker) Wait(ctx context.Context, sessionID string, done func(State) bool) (s State, ok bool) {
	if t == nil {
		return State{SessionID: sessionID, Status: StatusNone}, false
	}
	for {
		t.mu.Lock()
		s = t.stateLocked(sessionID)
		wake := t.wakes[sessionID]
		if wake == nil {
			wake = make(chan struct{})
			t.wakes[sessionID] = wake
		}
		t.mu.Unlock()
		if done(s) {
			return s, true
		}
		select {
		case <-wake:
		case <-ctx.Done():
			return s, false
		}
	}
}

// ── Subscription ──

// Subscribe has fn told each time a session's state changes, in order. fn runs
// on the reporting goroutine with no lock held: it may ask the tracker
// anything, and must not block. Events that change nothing (LastEventAt
// aside) are not passed on.
func (t *Tracker) Subscribe(fn func(Change)) (unsubscribe func()) {
	t.mu.Lock()
	defer t.mu.Unlock()
	id := t.nextID
	t.nextID++
	t.listeners[id] = fn
	return func() {
		t.mu.Lock()
		delete(t.listeners, id)
		t.mu.Unlock()
	}
}

func (t *Tracker) deliver() {
	t.mu.Lock()
	if t.delivering {
		t.mu.Unlock()
		return
	}
	t.delivering = true
	for len(t.pending) > 0 {
		batch := t.pending
		t.pending = nil
		fns := make([]func(Change), 0, len(t.listeners))
		for _, fn := range t.listeners {
			fns = append(fns, fn)
		}
		t.mu.Unlock()
		for _, c := range batch {
			for _, fn := range fns {
				fn(c)
			}
		}
		t.mu.Lock()
	}
	t.delivering = false
	t.mu.Unlock()
}

// ── Working it out ──

func (t *Tracker) chat(sessionID string) (Chat, bool) {
	if t.src.Chat == nil {
		return Chat{}, false
	}
	return t.src.Chat(sessionID)
}

func (t *Tracker) wakeLocked(sessionID string) {
	if wake := t.wakes[sessionID]; wake != nil {
		close(wake)
		delete(t.wakes, sessionID)
	}
}

func (t *Tracker) stateLocked(sessionID string) State {
	e := t.entries[sessionID]
	if e == nil {
		e = &entry{}
	}
	return t.look(sessionID, e)
}

func (t *Tracker) publishLocked(sessionID string, e *entry) {
	after := t.look(sessionID, e)
	if e.since.IsZero() || after.Bucket() != e.published.Bucket() {
		e.since = t.now()
		after.Since = e.since.UnixMilli()
	}
	before := e.published
	if before.SessionID == "" {
		before = State{SessionID: sessionID, Status: StatusNone}
	}
	e.published = after
	if !after.sameAs(before) {
		t.pending = append(t.pending, Change{Before: before, After: after})
	}
	t.wakeLocked(sessionID)
}

// look puts a session's events and its sources together.
func (t *Tracker) look(sessionID string, e *entry) State {
	chat, isChat := t.chat(sessionID)
	s := State{SessionID: sessionID, Status: StatusNone}
	if !e.lastEvent.IsZero() {
		s.LastEventAt = e.lastEvent.UnixMilli()
	}
	if !e.since.IsZero() {
		s.Since = e.since.UnixMilli()
	}
	s.Alive = t.src.TerminalUp != nil && t.src.TerminalUp(sessionID)
	call := e.tool()
	doing := call.doing
	if doing == "" {
		doing = e.doing
	}
	turn, blocked, up := e.turn, e.blocked, e.up
	compacting, tool := e.compacting, call.name
	if isChat {
		e.syncChat(chat)
		turn, blocked, up = chat.Working, chat.Approvals > 0, true
		tool, doing = chat.Tool, chat.Doing
		s.Alive = s.Alive || chat.Working
	}
	if !s.Alive {
		// The process that would have said it was done is gone.
		return s
	}
	e.settleAgents()
	s.AgentUp = up
	s.Blocked, s.Flagged = blocked, e.flagged
	s.Working = turn && !blocked
	s.Compacting = compacting && turn
	s.Unread = e.unread && !turn
	s.Failed = e.failed
	s.Tool = tool
	s.Agents, s.Commands = e.agents.size(), e.commands
	if s.NeedsUser() {
		s.Notice, s.Ask = e.notice, e.ask
	}
	s.Status = statusOf(s, doing, up)
	return s
}

func statusOf(s State, doing Status, up bool) Status {
	switch {
	case s.NeedsUser():
		return StatusActionRequired
	case s.Compacting:
		return StatusCompacting
	case s.Working && doing != "":
		return doing
	case s.Working:
		return StatusThinking
	case s.Unread:
		return StatusTaskComplete
	case s.Background():
		return StatusBackground
	case up:
		return StatusIdle
	}
	return StatusNone
}
