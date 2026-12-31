package notch

import (
	"reflect"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	// openDelay keeps a pointer sweeping over the menu bar from opening it.
	openDelay = 130 * time.Millisecond
	// closeDelay forgives a pointer that slips off for a moment.
	closeDelay = 220 * time.Millisecond
	// afterRead is the least an alert stays once the pointer leaves it.
	afterRead = 1800 * time.Millisecond
	// feedSettle gathers a burst of activity changes into one.
	feedSettle = 60 * time.Millisecond
)

// Panel is one screen's window. Its calls must return at once: they are made
// with the controller locked, some from the main thread.
type Panel interface {
	// Place pins the panel above the menu bar at r and shows it.
	Place(r Rect)
	// SetInteractive takes clicks, or lets them by to what is underneath.
	SetInteractive(on bool)
	// SetKeyboard takes the keyboard without bringing Qterm forward, or hands
	// it back to the app that had it.
	SetKeyboard(on bool)
	// Render draws a snapshot.
	Render(s Snapshot)
	// Hover says where in the panel the pointer is, or that it left.
	Hover(p Point, on bool)
	Close()
}

// Desk is the desktop the notch lives on. Its calls must return at once too.
type Desk interface {
	// Open makes a click-through panel for a display.
	Open(d Display) Panel
	// Cursor is where the pointer is.
	Cursor() (Point, bool)
	// Watch asks for Controller.PointerMoved while the pointer is in one of
	// the zones, and once as it leaves. None stops it.
	Watch(zones []Rect)
}

// Clock tells the time, for tests to take over.
type Clock interface {
	Now() time.Time
	AfterFunc(d time.Duration, fn func()) (stop func())
}

type systemClock struct{}

func (systemClock) Now() time.Time { return time.Now() }
func (systemClock) AfterFunc(d time.Duration, fn func()) func() {
	t := time.AfterFunc(d, fn)
	return func() { t.Stop() }
}

// Options are what a Controller works with.
type Options struct {
	Desk Desk
	// Fallback tells the user what the notch no longer can.
	Fallback func(Notice)
	// Clock is the system's when nil.
	Clock Clock
}

// timer is one pending delay. Whoever holds it compares pointers, so a delay
// that fires as it is cancelled does nothing.
type timer struct{ stop func() }

// slot is the notch on one display.
type slot struct {
	display Display
	panel   Panel
	// drawn is how much the page says it covers.
	drawn    Size
	expanded bool
	// settled: something here was just dealt with, so the pointer still over
	// it is not asking for the list until it has left.
	settled     bool
	reply       ReplyState
	reading     bool
	interactive bool
	hovering    bool
	opening     *timer
	closing     *timer
	shown       *Snapshot
}

func (s *slot) stopOpening() {
	if s.opening != nil {
		s.opening.stop()
		s.opening = nil
	}
}

func (s *slot) stopClosing() {
	if s.closing != nil {
		s.closing.stop()
		s.closing = nil
	}
}

func (s *slot) setInteractive(on bool) {
	if s.interactive != on {
		s.interactive = on
		s.panel.SetInteractive(on)
	}
}

func (s *slot) setReply(next ReplyState) {
	had := s.reply == ReplyTyping
	s.reply = next
	if typing := next == ReplyTyping; typing != had {
		s.panel.SetKeyboard(typing)
	}
}

// collapse folds the list away.
func (s *slot) collapse() {
	s.stopOpening()
	s.stopClosing()
	s.expanded = false
}

// rest makes the slot inert: folded and out of the pointer's way.
func (s *slot) rest() {
	s.collapse()
	s.reading = false
	s.setInteractive(false)
}

// Controller decides what every panel shows. It is safe for use from any
// goroutine, the main thread included: it never waits for a panel.
type Controller struct {
	desk     Desk
	clock    Clock
	fallback func(Notice)

	mu       sync.Mutex
	mode     Mode
	inFront  bool
	activity Activity
	bots     []Bot
	slots    []*slot
	board    board
	// countdown runs while an alert is on show and nobody is at it.
	countdown *timer
	since     time.Time
	// unsent are failed replies waiting for the box to be free.
	unsent []Notice
	cursor Point
	onDesk bool
	zones  []Rect
}

// New returns a controller that is off until SetMode.
func New(o Options) *Controller {
	c := &Controller{desk: o.Desk, clock: o.Clock, fallback: o.Fallback, mode: Off}
	if c.clock == nil {
		c.clock = systemClock{}
	}
	if c.fallback == nil {
		c.fallback = func(Notice) {}
	}
	c.activity = c.activity.orEmpty()
	return c
}

// Follow takes activity from feed until stop.
func (c *Controller) Follow(feed Feed) (stop func()) {
	read := func() { c.SetActivity(feed.Activity()) }
	changed, cancel := c.Gather(read)
	unsubscribe := feed.Subscribe(changed)
	read()
	return func() {
		unsubscribe()
		cancel()
	}
}

// Gather turns bursts of poke into single calls of fn, a moment after each
// burst starts, until stop.
func (c *Controller) Gather(fn func()) (poke, stop func()) {
	var mu sync.Mutex
	var pending *timer
	poke = func() {
		mu.Lock()
		defer mu.Unlock()
		if pending != nil {
			return
		}
		t := &timer{}
		t.stop = c.clock.AfterFunc(feedSettle, func() {
			mu.Lock()
			live := pending == t
			if live {
				pending = nil
			}
			mu.Unlock()
			if live {
				fn()
			}
		})
		pending = t
	}
	stop = func() {
		mu.Lock()
		defer mu.Unlock()
		if pending != nil {
			pending.stop()
			pending = nil
		}
	}
	return poke, stop
}

// SetMode applies the setting. Panels come and go with SetDisplays.
func (c *Controller) SetMode(m Mode) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.mode = m
	c.commitLocked()
}

// SetDisplays opens a panel on each display and closes the ones left over.
func (c *Controller) SetDisplays(displays []Display) {
	c.mu.Lock()
	defer c.mu.Unlock()
	kept := make([]*slot, 0, len(displays))
	for _, d := range displays {
		s := c.slotLocked(d.ID)
		if s == nil {
			s = &slot{panel: c.desk.Open(d), reply: ReplyClosed}
		}
		s.display = d
		// Even when nothing moved: the system shifts windows as screens change.
		s.panel.Place(d.PanelRect())
		kept = append(kept, s)
	}
	for _, s := range c.slots {
		if !slices.Contains(kept, s) {
			s.collapse()
			s.panel.Close()
		}
	}
	c.slots = kept
	c.commitLocked()
}

// Close takes every panel down.
func (c *Controller) Close() {
	c.mu.Lock()
	c.mode = Off
	c.board = board{}
	c.unsent = nil
	c.mu.Unlock()
	c.SetDisplays(nil)
}

// SetInFront says whether one of Qterm's own windows is in use, which
// already shows everything the notch would.
func (c *Controller) SetInFront(on bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.inFront == on {
		return
	}
	c.inFront = on
	c.commitLocked()
}

// SetActivity replaces what the agents are doing.
func (c *Controller) SetActivity(a Activity) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.activity = a.orEmpty()
	c.commitLocked()
}

// SetBots replaces the bots and their job counts.
func (c *Controller) SetBots(bots []Bot) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.bots = bots
	c.commitLocked()
}

// Show puts a notice on every notch. False means it can't, and the caller
// should tell the user another way.
func (c *Controller) Show(n Notice) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.mode == Off || len(c.slots) == 0 || (c.inFront && !n.Force) {
		return false
	}
	// A reply being written keeps the notch: only news from that same session
	// may take its place, or the text would end up in another one.
	if c.writingLocked() {
		cur := c.board.active
		if n.Send == nil || n.SessionID == "" || cur == nil || cur.unsent() || cur.notice.SessionID != n.SessionID {
			return false
		}
	}
	c.board.post(n, c.clock.Now())
	c.stopCountdownLocked()
	c.commitLocked()
	return true
}

// Withdraw takes down the notices with these tags: they were dealt with
// elsewhere.
func (c *Controller) Withdraw(tags ...string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.dropLocked(func(e *entry) bool { return e.notice.Tag != "" && slices.Contains(tags, e.notice.Tag) })
}

// Forget takes down everything about a session.
func (c *Controller) Forget(sessionID string) {
	if sessionID == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.dropLocked(func(e *entry) bool { return e.notice.SessionID == sessionID })
}

// Seen takes down what the user has now read by looking at the session. An
// approval stays until answered, and so does a reply they are writing.
func (c *Controller) Seen(sessionID string) {
	if sessionID == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.writingLocked() {
		return
	}
	c.dropLocked(func(e *entry) bool { return e.notice.SessionID == sessionID && !e.pending })
}

func (c *Controller) dropLocked(match func(*entry) bool) {
	before := len(c.board.entries)
	if c.board.drop(match) {
		c.closeRepliesLocked()
	}
	if len(c.board.entries) != before {
		c.commitLocked()
	}
}

// PointerMoved is the Desk's news of the pointer.
func (c *Controller) PointerMoved(p Point) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cursor, c.onDesk = p, true
	c.settleLocked()
}

// --- What a panel's page asks for ---

// Snapshot is what a display's panel should be showing.
func (c *Controller) Snapshot(displayID uint32) (Snapshot, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := c.slotLocked(displayID)
	if s == nil {
		return Snapshot{}, false
	}
	return c.snapshotLocked(s), true
}

// Drawn is the page's word on how much of its panel it covers.
func (c *Controller) Drawn(displayID uint32, size Size) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if s := c.slotLocked(displayID); s != nil {
		s.drawn = size.clamp()
		c.commitLocked()
	}
}

// SetReply follows the reply box on a display.
func (c *Controller) SetReply(displayID uint32, state ReplyState) {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := c.slotLocked(displayID)
	if s == nil || c.board.active == nil {
		return
	}
	switch state {
	case ReplyClosed, ReplyHeld, ReplyTyping:
		s.setReply(state)
		c.commitLocked()
	}
}

// KeyboardLost is the user going to another app mid-reply: what they wrote
// stays up.
func (c *Controller) KeyboardLost(displayID uint32) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if s := c.slotLocked(displayID); s != nil && s.reply == ReplyTyping {
		s.setReply(ReplyHeld)
		c.commitLocked()
	}
}

// Dismiss closes an alert. An unanswered approval only shrinks back, and goes
// for good when closed in the open list.
func (c *Controller) Dismiss(alertID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.board.find(alertID)
	if e == nil {
		return
	}
	if e == c.board.active {
		c.board.shrink()
		c.dealtWithLocked()
	}
	if c.anyLocked(func(s *slot) bool { return s.expanded }) {
		c.board.drop(func(x *entry) bool { return x == e })
	}
	c.commitLocked()
}

// Act presses one of an alert's buttons.
func (c *Controller) Act(alertID, actionID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.board.find(alertID)
	if e == nil {
		return
	}
	at := slices.IndexFunc(e.alert.Actions, func(a Action) bool { return a.ID == actionID })
	if at < 0 {
		return
	}
	if e.notice.Actions[at].Opens {
		c.openLocked(e)
		return
	}
	c.retireLocked(alertID)
	if run := e.notice.Actions[at].Run; run != nil {
		go run()
	}
	if e.pending && !c.anyLocked(func(s *slot) bool { return s.expanded }) {
		c.stopCountdownLocked()
		c.board.showNext()
	}
	c.commitLocked()
}

// Open follows an alert to what it is about. An approval isn't answered by
// that, so it stays in the open list.
func (c *Controller) Open(alertID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if e := c.board.find(alertID); e != nil {
		c.openLocked(e)
	}
}

func (c *Controller) openLocked(e *entry) {
	if !e.pending {
		c.retireLocked(e.alert.ID)
	} else if e == c.board.active {
		c.board.shrink()
	}
	c.dealtWithLocked()
	c.collapseLocked()
	if e.notice.Open != nil {
		go e.notice.Open()
	}
	c.commitLocked()
}

// Collapse folds every open list away.
func (c *Controller) Collapse() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.dealtWithLocked()
	c.collapseLocked()
	c.commitLocked()
}

// Reply sends what was typed. A reply that can't be delivered comes back
// with its text.
func (c *Controller) Reply(alertID, text string) {
	text = strings.TrimSpace(text)
	c.mu.Lock()
	defer c.mu.Unlock()
	if e := c.board.find(alertID); text == "" || e == nil || e.notice.Send == nil {
		return
	}
	n := c.retireLocked(alertID).notice
	c.commitLocked()
	go func() {
		err := n.Send(text)
		if err == nil {
			return
		}
		name := n.Name
		if name == "" {
			name = "The agent"
		}
		back := Notice{
			Kind: KindError, Title: name + ": reply not sent", Body: err.Error(),
			Name: n.Name, SessionID: n.SessionID, Project: n.Project, Color: n.Color,
			Open: n.Open, Send: n.Send, Reply: n.Reply, Force: true,
		}
		back.Reply.Draft = text
		c.mu.Lock()
		defer c.mu.Unlock()
		c.unsent = append(c.unsent, back)
		c.commitLocked()
	}()
}

// --- Inside ---

func (c *Controller) slotLocked(displayID uint32) *slot {
	for _, s := range c.slots {
		if s.display.ID == displayID {
			return s
		}
	}
	return nil
}

func (c *Controller) anyLocked(match func(*slot) bool) bool {
	return slices.ContainsFunc(c.slots, match)
}

// Writing reports whether the user has a reply half-written in the notch.
func (c *Controller) Writing() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.writingLocked()
}

// writingLocked: there is text of the user's in the box, or about to be.
func (c *Controller) writingLocked() bool {
	return (c.board.active != nil && c.board.active.unsent()) ||
		c.anyLocked(func(s *slot) bool { return s.reply != ReplyClosed })
}

func (c *Controller) heldLocked() bool {
	return c.anyLocked(func(s *slot) bool { return s.reading || s.reply != ReplyClosed })
}

func (c *Controller) closeRepliesLocked() {
	for _, s := range c.slots {
		s.setReply(ReplyClosed)
	}
}

func (c *Controller) collapseLocked() {
	for _, s := range c.slots {
		s.collapse()
	}
}

// retireLocked takes an answered alert off the board.
func (c *Controller) retireLocked(alertID string) *entry {
	e := c.board.find(alertID)
	if e != nil && c.board.drop(func(x *entry) bool { return x == e }) {
		c.dealtWithLocked()
	}
	return e
}

// dealtWithLocked follows the user being done with what was on show.
func (c *Controller) dealtWithLocked() {
	c.closeRepliesLocked()
	for _, s := range c.slots {
		s.settled = true
	}
}

// hiddenLocked: nothing is drawn, as Qterm itself is what the user is in.
func (c *Controller) hiddenLocked() bool {
	if c.mode == Off {
		return true
	}
	return c.inFront && (c.board.active == nil || !c.board.active.notice.Force)
}

// idleLocked: only notifications are wanted and nothing waits on the user, so
// the notch doesn't answer to the pointer either.
func (c *Controller) idleLocked() bool {
	return c.mode == Notifications && c.board.active == nil &&
		len(c.activity.Waiting) == 0 && len(c.board.pending()) == 0
}

// commitLocked follows any change through: the pointer may now be on or off
// something, though it hasn't moved.
func (c *Controller) commitLocked() {
	c.returnUnsentLocked()
	if len(c.slots) > 0 {
		c.cursor, c.onDesk = c.desk.Cursor()
	}
	c.settleLocked()
}

func (c *Controller) settleLocked() {
	for _, s := range c.slots {
		c.aimLocked(s)
	}
	c.countdownLocked()
	c.watchLocked()
	for _, s := range c.slots {
		next := c.snapshotLocked(s)
		if s.shown == nil || !reflect.DeepEqual(*s.shown, next) {
			s.shown = &next
			s.panel.Render(next)
		}
	}
}

// returnUnsentLocked shows the next failed reply once the box is free.
func (c *Controller) returnUnsentLocked() {
	if len(c.unsent) == 0 || c.writingLocked() {
		return
	}
	if c.mode == Off || len(c.slots) == 0 {
		for _, n := range c.unsent {
			go c.fallback(n)
		}
		c.unsent = nil
		return
	}
	n := c.unsent[0]
	c.unsent = c.unsent[1:]
	c.stopCountdownLocked()
	c.board.post(n, c.clock.Now())
}

// zoneLocked is where the pointer means something to a slot. False: nowhere.
func (c *Controller) zoneLocked(s *slot) (Rect, bool) {
	switch {
	case c.hiddenLocked() || c.idleLocked():
		return Rect{}, false
	case s.expanded:
		return s.display.Island(s.drawn, hubCushion), true
	case c.board.active != nil:
		return s.display.Island(s.drawn, alertCushion), true
	default:
		return s.display.Island(s.drawn, restCushion), true
	}
}

// aimLocked brings a slot in line with where the pointer is.
func (c *Controller) aimLocked(s *slot) {
	zone, live := c.zoneLocked(s)
	if !live {
		if s.reply == ReplyTyping {
			s.setReply(ReplyHeld)
		}
		s.rest()
		c.hoverLocked(s, false)
		return
	}
	inside := c.onDesk && zone.Contains(c.cursor)
	if !inside {
		s.settled = false
	}
	switch {
	case s.expanded:
		s.stopOpening()
		s.reading = false
		s.setInteractive(true)
		if inside {
			s.stopClosing()
		} else if s.closing == nil {
			s.closing = c.delayLocked(closeDelay, func(t *timer) bool { return s.closing == t }, func() {
				s.closing = nil
				s.expanded = false
			})
		}
	case c.board.active != nil:
		s.stopOpening()
		s.reading = inside
		s.setInteractive(inside)
	default:
		s.reading = false
		s.setInteractive(inside && s.drawn.visible())
		if !inside {
			s.stopOpening()
		} else if s.opening == nil && !s.settled {
			s.opening = c.delayLocked(openDelay, func(t *timer) bool { return s.opening == t }, func() {
				s.opening = nil
				s.expanded = true
			})
		}
	}
	c.hoverLocked(s, inside && s.interactive)
}

// hoverLocked passes the pointer on to the page while it can be clicked.
func (c *Controller) hoverLocked(s *slot, on bool) {
	if !on && !s.hovering {
		return
	}
	s.hovering = on
	at := s.display.PanelRect()
	s.panel.Hover(Point{X: c.cursor.X - at.X, Y: c.cursor.Y - at.Y}, on)
}

// delayLocked runs then after d, unless live says it was called off.
func (c *Controller) delayLocked(d time.Duration, live func(*timer) bool, then func()) *timer {
	t := &timer{}
	t.stop = c.clock.AfterFunc(d, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		if !live(t) {
			return
		}
		then()
		c.commitLocked()
	})
	return t
}

func (c *Controller) stopCountdownLocked() {
	if c.countdown != nil {
		c.countdown.stop()
		c.countdown = nil
	}
}

// countdownLocked runs down the alert on show, and stops while it is read.
func (c *Controller) countdownLocked() {
	e := c.board.active
	if e == nil {
		c.stopCountdownLocked()
		return
	}
	if e.alert.DurationMs == 0 {
		return
	}
	if c.heldLocked() {
		if c.countdown != nil {
			c.stopCountdownLocked()
			e.left = max(e.left-c.clock.Now().Sub(c.since), afterRead)
		}
		return
	}
	if c.countdown != nil {
		return
	}
	c.since = c.clock.Now()
	c.countdown = c.delayLocked(e.left, func(t *timer) bool { return c.countdown == t }, func() {
		c.countdown = nil
		c.board.shrink()
	})
}

func (c *Controller) watchLocked() {
	zones := make([]Rect, 0, len(c.slots))
	for _, s := range c.slots {
		if zone, live := c.zoneLocked(s); live {
			zones = append(zones, zone)
		}
	}
	if !slices.Equal(zones, c.zones) {
		c.zones = zones
		c.desk.Watch(zones)
	}
}

func (c *Controller) snapshotLocked(s *slot) Snapshot {
	snap := Snapshot{
		Housing: s.display.Housing, Mode: c.mode,
		Pending: []Alert{}, Activity: Activity{}.orEmpty(), Bots: []Bot{},
	}
	if c.hiddenLocked() {
		return snap
	}
	snap.Expanded = s.expanded
	snap.Pending = c.board.pending()
	snap.Activity = c.activity
	snap.Bots = append(snap.Bots, c.bots...)
	if e := c.board.active; e != nil {
		alert := e.alert
		snap.Alert = &alert
		snap.Held = c.heldLocked()
	}
	return snap
}
