package chat

import (
	"regexp"
	"strings"
)

// Why a turn ended without finishing, for whoever has to do something about
// it: the app (carry on when the limit resets), the session that handed the
// work over (put another agent on it), or the user (sign in). Read from the
// notice the chat shows for it, so it works the same for every agent.

// FailureKind is what went wrong, by what can be done about it.
type FailureKind string

const (
	// FailureLimit: the agent's plan is used up.
	FailureLimit FailureKind = "limit"
	// FailureSignIn: the agent isn't signed in.
	FailureSignIn FailureKind = "sign-in"
	// FailureNotInstalled: its command-line tool isn't on this machine.
	FailureNotInstalled FailureKind = "not-installed"
	// FailureOther is anything else; trying again may do.
	FailureOther FailureKind = "other"
)

// Failure is why a turn didn't finish.
type Failure struct {
	Kind FailureKind
	Text string
	// ResetsAt is when a limit resets, epoch milliseconds; 0 when the agent
	// didn't say.
	ResetsAt int64
	// ItemID is the notice that reported it.
	ItemID string
}

var (
	// The ways agents say their plan is used up. Not a passing "too many
	// requests": agents wait those out themselves.
	limitReached = regexp.MustCompile(`(?i)usage limit|hit (your|its|the) [\w -]*limit|limit (has been |was )?(reached|exceeded)|(exceeded|reached|exhausted) (your|the|its) [\w -]*(quota|limit)|quota (has been )?(exceeded|reached|exhausted)|out of (credits|quota|usage)|insufficient (credits|quota|balance)|RESOURCE_EXHAUSTED`)
	// …said of something else that has limits.
	notThePlan = regexp.MustCompile(`(?i)length limit|turn limit|context (window|length|limit)|token limit|size limit`)
	// The app's own word for it, which has no fix to go by when there is
	// nothing the app can run to install it.
	notInstalled = regexp.MustCompile(`\bisn['’]t installed\.`)
)

// FailureOf reads why a turn failed from the item that said so.
func FailureOf(it Item) Failure {
	f := Failure{Kind: FailureOther, Text: strings.TrimSpace(it.Text), ItemID: it.ID}
	if it.Limit != nil {
		f.Kind, f.ResetsAt = FailureLimit, it.Limit.ResetsAt
		return f
	}
	for _, fix := range it.Fixes {
		switch fix.Kind {
		case "sign-in":
			f.Kind = FailureSignIn
			return f
		case "install":
			f.Kind = FailureNotInstalled
			return f
		}
	}
	switch {
	case notInstalled.MatchString(it.Text):
		f.Kind = FailureNotInstalled
	case limitReached.MatchString(it.Text) && !notThePlan.MatchString(it.Text):
		f.Kind = FailureLimit
	}
	return f
}

// mergeFailure keeps the one that says why: a turn can report its end more than
// once ("limit reached, resets at 3", then "the request failed").
func mergeFailure(known *Failure, next Failure) *Failure {
	switch {
	case known == nil,
		known.Kind == FailureOther && next.Kind != FailureOther,
		known.Kind == next.Kind && known.ResetsAt == 0 && next.ResetsAt != 0:
		return &next
	}
	return known
}

// noteFailureLocked follows what an item says of the turn under way.
func (m *Manager) noteFailureLocked(c *chat, it Item, isNew bool) {
	if c.side || !c.working {
		return
	}
	switch it.Kind {
	case "notice":
		// A tool server being down doesn't end the turn: the agent goes without.
		if it.Tone == "error" && !strings.HasPrefix(it.ID, ServersNoticePrefix) {
			c.failure = mergeFailure(c.failure, FailureOf(it))
		}
	case "assistant", "tool":
		// It went on, so whatever it was didn't stop the turn.
		if isNew && c.failure != nil && c.failure.Kind == FailureOther {
			c.failure = nil
		}
	}
}

// NoteFailure records a failure that came outside a turn.
func (m *Manager) NoteFailure(sessionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if c := m.chats[sessionID]; c != nil && !c.working {
		c.failedLast = true
	}
}

// FailedLast reports whether the last turn that ended was one that failed.
func (m *Manager) FailedLast(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.chats[sessionID]
	return c != nil && c.failedLast
}
