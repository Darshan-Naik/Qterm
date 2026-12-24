package bots

import (
	"strings"
	"sync"
	"time"
)

// MailKind says how something waiting for a bot is handed to it.
type MailKind int

const (
	// MailNews is how jobs and followed sessions are getting on. What piled up
	// goes in as one message, for one reply.
	MailNews MailKind = iota
	// MailMessage is another bot or a session talking to it. Each is answered
	// on its own.
	MailMessage
)

// Mail is one thing waiting for a bot.
type Mail struct {
	Text string
	Kind MailKind
	// JobID is the job this is the end of, if it is one.
	JobID string
}

// MailDelay is long enough for jobs that finish together to be told together,
// and for a message the user has queued to go first.
const MailDelay = 2 * time.Second

// Mailroom holds what workers, followed sessions, other bots and sessions have
// for each bot until it is free. Held here rather than in the bot's chat queue,
// which is the user's.
type Mailroom struct {
	// deliver hands text to a bot, and reports false when the bot can't take
	// it now: the end of its turn calls Schedule again.
	deliver func(botID, text string) bool
	delay   time.Duration

	mu      sync.Mutex
	waiting map[string][]Mail
	timers  map[string]*time.Timer
	// sending marks bots a delivery is under way for, so two never race. The
	// value says whether to try again after it: something changed meanwhile.
	sending map[string]bool
	closed  bool
}

// NewMailroom returns a mailroom that hands mail over with deliver.
func NewMailroom(delay time.Duration, deliver func(botID, text string) bool) *Mailroom {
	return &Mailroom{
		deliver: deliver,
		delay:   delay,
		waiting: map[string][]Mail{},
		timers:  map[string]*time.Timer{},
		sending: map[string]bool{},
	}
}

// Tell leaves mail for a bot.
func (m *Mailroom) Tell(botID string, mail Mail) {
	if botID == "" || strings.TrimSpace(mail.Text) == "" {
		return
	}
	m.mu.Lock()
	m.waiting[botID] = append(m.waiting[botID], mail)
	m.scheduleLocked(botID)
	m.mu.Unlock()
}

// Schedule tries again for a bot whose turn has ended.
func (m *Mailroom) Schedule(botID string) {
	m.mu.Lock()
	m.scheduleLocked(botID)
	m.mu.Unlock()
}

func (m *Mailroom) scheduleLocked(botID string) {
	if _, busy := m.sending[botID]; busy {
		m.sending[botID] = true
		return
	}
	if m.closed || len(m.waiting[botID]) == 0 || m.timers[botID] != nil {
		return
	}
	m.timers[botID] = time.AfterFunc(m.delay, func() { m.flush(botID) })
}

// flush hands over the news together, or else the oldest message alone.
func (m *Mailroom) flush(botID string) {
	m.mu.Lock()
	delete(m.timers, botID)
	if m.closed {
		m.mu.Unlock()
		return
	}
	now, left := nextMail(m.waiting[botID])
	if len(now) == 0 {
		m.mu.Unlock()
		return
	}
	m.sending[botID] = false
	m.setLocked(botID, left)
	m.mu.Unlock()

	texts := make([]string, len(now))
	for i, mail := range now {
		texts[i] = mail.Text
	}
	taken := m.deliver(botID, strings.Join(texts, "\n\n"))

	m.mu.Lock()
	again := m.sending[botID]
	delete(m.sending, botID)
	if !taken {
		// Back in front of anything that came meanwhile.
		m.setLocked(botID, append(now, m.waiting[botID]...))
	}
	if again {
		m.scheduleLocked(botID)
	}
	m.mu.Unlock()
}

func (m *Mailroom) setLocked(botID string, mail []Mail) {
	if len(mail) == 0 {
		delete(m.waiting, botID)
		return
	}
	m.waiting[botID] = mail
}

func nextMail(waiting []Mail) (now, left []Mail) {
	for _, mail := range waiting {
		if mail.Kind == MailNews {
			now = append(now, mail)
		} else {
			left = append(left, mail)
		}
	}
	if len(now) == 0 && len(left) > 0 {
		return left[:1:1], left[1:]
	}
	return now, left
}

// Forget drops everything waiting for a bot that is gone.
func (m *Mailroom) Forget(botID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.waiting, botID)
	if t := m.timers[botID]; t != nil {
		t.Stop()
		delete(m.timers, botID)
	}
}

// Untold is the jobs whose end a bot hasn't been told yet.
func (m *Mailroom) Untold(botID string) map[string]bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := map[string]bool{}
	for _, mail := range m.waiting[botID] {
		if mail.JobID != "" {
			out[mail.JobID] = true
		}
	}
	return out
}

// Pending reports whether any bot has something waiting that a restart would
// lose.
func (m *Mailroom) Pending() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.waiting) > 0 || len(m.sending) > 0
}

// Close stops every delivery still to come.
func (m *Mailroom) Close() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.closed = true
	for id, t := range m.timers {
		t.Stop()
		delete(m.timers, id)
	}
}
