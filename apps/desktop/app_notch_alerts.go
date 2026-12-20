package main

import (
	"strconv"
	"strings"
	"time"

	"qterm/internal/chat"
	"qterm/internal/notch"
	"qterm/internal/notify"
)

// notchNote is a notification on its way to the notch.
type notchNote struct {
	title     string
	body      string
	tag       string
	sessionID string
	// kind is inferred from the title and actions when empty.
	kind             notch.Kind
	onClick          func()
	actions          []notchNoteAction
	reply            func(string)
	replyPlaceholder string
	force            bool
	// keepPending overrides whether an unanswered alert stays in the hub.
	keepPending *bool
}

type notchNoteAction struct {
	label string
	run   func()
}

const notchReplyPlaceholder = "Reply to the agent…"

// postNote shows a notification in the notch while it is showing, and as a
// macOS banner otherwise, so the user never gets both.
func (a *App) postNote(n notify.Note, kind notify.Kind) {
	if a == nil {
		return
	}
	if a.showNotchNote(a.notchNoteFor(n, kind)) {
		return
	}
	if a.poster != nil {
		a.poster.Post(n)
	}
}

// notchNoteFor turns a banner into a notch alert: an approval gets Allow and
// Deny, and an agent waiting on the user or done with a turn takes a reply.
func (a *App) notchNoteFor(n notify.Note, kind notify.Kind) notchNote {
	sid := n.SessionID
	open := func() {
		if sid != "" {
			a.focusSessionInApp(sid)
			return
		}
		a.revealWindow()
	}
	out := notchNote{title: n.Title, body: n.Body, tag: n.ID, sessionID: sid, onClick: open}
	reply := func(text string) { _ = a.SendPromptToSession(sid, text) }
	switch {
	case n.ApprovalID != "" && sid != "":
		aid := n.ApprovalID
		answer := func(decision string) func() {
			return func() {
				_ = a.ChatRespondApproval(sid, aid, chat.ApprovalResponse{Decision: decision})
			}
		}
		out.kind = notch.KindApproval
		out.actions = []notchNoteAction{
			{label: "Allow", run: answer("allow")},
			{label: "Deny", run: answer("deny")},
			{label: "Open", run: open},
		}
	case kind == notify.KindNeedsInput && sid != "" && notch.InferKind(n.Title, nil, false) != notch.KindApproval:
		out.kind = notch.KindInput
		out.reply = reply
	case kind == notify.KindTaskComplete && sid != "":
		out.kind = notch.KindDone
		out.reply = reply
	}
	if out.reply != nil {
		out.replyPlaceholder = notchReplyPlaceholder
	}
	return out
}

// showNotchNote puts an alert in every notch window. False when the notch
// is off, has no window, or the main window is in front.
func (a *App) showNotchNote(in notchNote) bool {
	if a == nil {
		return false
	}
	if !in.force && a.mainInFront() {
		return false
	}
	n := &a.notch
	n.mu.Lock()
	hasSlots := len(n.slots) > 0
	n.mu.Unlock()
	if !hasSlots {
		return false
	}
	var project, color string
	if in.sessionID != "" {
		row := a.trayRowForSession(in.sessionID, "", "", "")
		project, color = row.Project, row.Color
	}
	labels := make([]string, 0, len(in.actions))
	for _, act := range in.actions {
		labels = append(labels, act.label)
	}
	kind := in.kind
	if kind == "" {
		kind = notch.InferKind(in.title, labels, in.reply != nil)
	}
	dur := notch.Duration(kind)

	n.mu.Lock()
	if len(n.slots) == 0 {
		n.mu.Unlock()
		return false
	}
	if in.tag != "" {
		n.dropTagLocked(in.tag)
	}
	n.seq++
	id := "notch-" + strconv.FormatUint(n.seq, 10)
	e := &notchEntry{
		onClick: in.onClick,
		actions: map[string]func(){},
		reply:   in.reply,
		forced:  in.force,
	}
	alert := NotchAlert{
		ID: id, Tag: in.tag, Kind: string(kind),
		Title: strings.TrimSpace(in.title), Body: strings.TrimSpace(in.body),
		Project: project, Color: color, SessionID: in.sessionID,
		Actions:  []NotchAlertAction{},
		HasReply: in.reply != nil, ReplyPlaceholder: in.replyPlaceholder,
		CreatedAt: time.Now().UnixMilli(), DurationMs: dur.Milliseconds(),
	}
	for i, act := range in.actions {
		actID := "act-" + strconv.Itoa(i)
		e.actions[actID] = act.run
		alert.Actions = append(alert.Actions, NotchAlertAction{ID: actID, Label: act.label, Tone: notch.ActionTone(act.label)})
	}
	e.alert = alert
	// An approval the notch can answer stays in the hub until it is.
	e.keepPending = kind == notch.KindApproval && len(in.actions) > 0
	if in.keepPending != nil {
		e.keepPending = *in.keepPending
	}
	if n.entries == nil {
		n.entries = map[string]*notchEntry{}
	}
	n.entries[id] = e
	n.order = append(n.order, id)
	n.active = id
	a.scheduleNotchDismissLocked(dur)
	n.mu.Unlock()
	a.pushNotch()
	return true
}

// closeNotchNotes takes down alerts by tag, as answered elsewhere.
func (a *App) closeNotchNotes(tags ...string) {
	if a == nil {
		return
	}
	n := &a.notch
	n.mu.Lock()
	changed := false
	for _, tag := range tags {
		if tag != "" && n.dropTagLocked(tag) {
			changed = true
		}
	}
	n.mu.Unlock()
	if changed {
		a.pushNotch()
	}
}

func (n *notchState) dropTagLocked(tag string) bool {
	dropped := false
	for id, e := range n.entries {
		if e.alert.Tag != tag {
			continue
		}
		n.removeLocked(id)
		dropped = true
	}
	return dropped
}

func (n *notchState) removeLocked(id string) {
	delete(n.entries, id)
	for i, cur := range n.order {
		if cur == id {
			n.order = append(n.order[:i], n.order[i+1:]...)
			break
		}
	}
	if n.active == id {
		n.active = ""
		n.clearAlertTimerLocked()
	}
}

func (n *notchState) clearAlertTimerLocked() {
	n.alertGen++
	if n.alertTimer != nil {
		n.alertTimer.Stop()
		n.alertTimer = nil
	}
}

// scheduleNotchDismissLocked shrinks the current alert back after d, unless
// the user is reading or typing into it.
func (a *App) scheduleNotchDismissLocked(d time.Duration) {
	n := &a.notch
	n.clearAlertTimerLocked()
	if d <= 0 || n.anyHoldingLocked() {
		return
	}
	gen := n.alertGen
	n.alertTimer = time.AfterFunc(d, func() { a.notchAlertTimedOut(gen) })
}

func (a *App) notchAlertTimedOut(gen uint64) {
	n := &a.notch
	n.mu.Lock()
	if gen != n.alertGen {
		n.mu.Unlock()
		return
	}
	n.alertTimer = nil
	if e := n.entries[n.active]; e != nil && !e.keepPending {
		n.removeLocked(n.active)
	}
	n.active = ""
	n.mu.Unlock()
	a.pushNotch()
}

// releaseNotchTypingLocked ends any reply in progress once an alert is answered.
func (n *notchState) releaseNotchTypingLocked() {
	for _, s := range n.slots {
		s.typing = false
	}
}

// DismissNotchAlert hides an alert. An approval dismissed from its toast
// stays in the hub; dismissed from the hub, it goes.
func (a *App) DismissNotchAlert(alertID string) {
	n := &a.notch
	n.mu.Lock()
	e := n.entries[alertID]
	if e == nil {
		n.mu.Unlock()
		return
	}
	if n.active == alertID {
		n.clearAlertTimerLocked()
		n.active = ""
	}
	if !e.keepPending || n.anyExpandedLocked() {
		n.removeLocked(alertID)
	}
	n.mu.Unlock()
	a.pushNotch()
}

// RunNotchAlertAction presses one of an alert's buttons.
func (a *App) RunNotchAlertAction(alertID, actionID string) {
	n := &a.notch
	n.mu.Lock()
	e := n.entries[alertID]
	if e == nil {
		n.mu.Unlock()
		return
	}
	run := e.actions[actionID]
	n.removeLocked(alertID)
	n.releaseNotchTypingLocked()
	n.mu.Unlock()
	a.pushNotch()
	if run != nil {
		run()
	}
}

// OpenNotchAlert opens what an alert is about and takes it down.
func (a *App) OpenNotchAlert(alertID string) {
	n := &a.notch
	n.mu.Lock()
	e := n.entries[alertID]
	if e == nil {
		n.mu.Unlock()
		return
	}
	click := e.onClick
	if !e.keepPending {
		n.removeLocked(alertID)
	} else if n.active == alertID {
		n.clearAlertTimerLocked()
		n.active = ""
	}
	n.mu.Unlock()
	a.collapseAllNotch()
	if click != nil {
		click()
		return
	}
	a.revealWindow()
}

// ReplyNotchAlert sends the user's reply to the alert's session.
func (a *App) ReplyNotchAlert(alertID, text string) bool {
	text = strings.TrimSpace(text)
	n := &a.notch
	n.mu.Lock()
	e := n.entries[alertID]
	if text == "" || e == nil || e.reply == nil {
		n.mu.Unlock()
		return false
	}
	reply := e.reply
	n.removeLocked(alertID)
	n.releaseNotchTypingLocked()
	n.mu.Unlock()
	a.pushNotch()
	reply(text)
	return true
}

// PreviewNotch shows a sample approval in the notch, from Settings.
func (a *App) PreviewNotch() {
	sid := a.focusedSessionID
	name := "The agent"
	if sid != "" {
		name = a.sessionNotifyName(sid)
	}
	keep := false
	open := func() {
		if sid != "" {
			a.focusSessionInApp(sid)
			return
		}
		a.revealWindow()
	}
	a.showNotchNote(notchNote{
		title:     name + " needs your approval",
		body:      "Run pnpm test",
		tag:       "notch-preview",
		sessionID: sid,
		kind:      notch.KindApproval,
		onClick:   open,
		force:     true,
		actions: []notchNoteAction{
			{label: "Allow", run: func() {}},
			{label: "Deny", run: func() {}},
			{label: "Open", run: open},
		},
		keepPending: &keep,
	})
}
