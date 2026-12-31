package notch

import (
	"slices"
	"strconv"
	"time"
)

// How long an alert stays by itself, by how much it matters.
var stays = map[Kind]time.Duration{
	KindApproval: 14 * time.Second,
	KindInput:    10 * time.Second,
	KindError:    8 * time.Second,
	KindDone:     6 * time.Second,
	KindInfo:     6 * time.Second,
}

// entry is a notice on the board.
type entry struct {
	notice Notice
	alert  Alert
	// pending keeps it in the open list after its alert shrank.
	pending bool
	// left is what remains of its time on show.
	left time.Duration
}

func (e *entry) unsent() bool { return e.alert.Reply != nil && e.alert.Reply.Draft != "" }

// board holds the notices still around: at most one on show, and the
// approvals nobody has answered.
type board struct {
	entries []*entry
	active  *entry
	seq     int
}

// post puts a notice on show in place of the current one.
func (b *board) post(n Notice, now time.Time) *entry {
	if n.Tag != "" {
		b.drop(func(e *entry) bool { return e.notice.Tag == n.Tag })
	}
	b.shrink()
	b.seq++
	e := &entry{notice: n, pending: n.Kind == KindApproval && !n.Transient, left: stays[n.Kind]}
	if n.Send != nil && n.Reply.Draft != "" {
		// Text the user wrote never goes away by itself.
		e.left = 0
	}
	e.alert = Alert{
		ID: "a" + strconv.Itoa(b.seq), Kind: n.Kind, Title: n.Title, Body: n.Body,
		Project: n.Project, Color: n.Color, SessionID: n.SessionID,
		Actions:   make([]Action, 0, len(n.Actions)),
		Request:   n.Request,
		CreatedAt: now.UnixMilli(), DurationMs: e.left.Milliseconds(),
	}
	for i, act := range n.Actions {
		e.alert.Actions = append(e.alert.Actions, Action{ID: strconv.Itoa(i), Label: act.Label, Tone: act.Tone})
	}
	if n.Send != nil {
		reply := n.Reply
		e.alert.Reply = &reply
	}
	b.entries = append(b.entries, e)
	b.active = e
	return e
}

// shrink takes the current alert off show. A pending one stays on the board.
func (b *board) shrink() {
	e := b.active
	b.active = nil
	if e != nil && !e.pending {
		b.drop(func(x *entry) bool { return x == e })
	}
}

// showNext puts the approval that has waited longest on show, so several are
// worked through without leaving the notch.
func (b *board) showNext() {
	if b.active != nil {
		return
	}
	for _, e := range b.entries {
		if e.pending {
			e.left = stays[e.notice.Kind]
			b.active = e
			return
		}
	}
}

// drop removes what match picks and reports whether the one on show went.
func (b *board) drop(match func(*entry) bool) (shown bool) {
	b.entries = slices.DeleteFunc(b.entries, func(e *entry) bool {
		if !match(e) {
			return false
		}
		if e == b.active {
			b.active = nil
			shown = true
		}
		return true
	})
	return shown
}

func (b *board) find(id string) *entry {
	for _, e := range b.entries {
		if e.alert.ID == id {
			return e
		}
	}
	return nil
}

func (b *board) pending() []Alert {
	out := []Alert{}
	for _, e := range b.entries {
		if e.pending {
			out = append(out, e.alert)
		}
	}
	return out
}
