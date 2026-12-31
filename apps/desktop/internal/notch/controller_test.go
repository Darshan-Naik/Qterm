package notch

import (
	"errors"
	"slices"
	"sync"
	"testing"
	"time"
)

// fakeClock fires delays only when told time has passed.
type fakeClock struct {
	mu     sync.Mutex
	now    time.Time
	timers []*fakeTimer
}

type fakeTimer struct {
	at   time.Time
	fn   func()
	dead bool
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) AfterFunc(d time.Duration, fn func()) func() {
	c.mu.Lock()
	defer c.mu.Unlock()
	t := &fakeTimer{at: c.now.Add(d), fn: fn}
	c.timers = append(c.timers, t)
	return func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		t.dead = true
	}
}

func (c *fakeClock) advance(d time.Duration) {
	c.mu.Lock()
	end := c.now.Add(d)
	for {
		var next *fakeTimer
		for _, t := range c.timers {
			if !t.dead && !t.at.After(end) && (next == nil || t.at.Before(next.at)) {
				next = t
			}
		}
		if next == nil {
			break
		}
		next.dead = true
		c.now = next.at
		c.mu.Unlock()
		next.fn()
		c.mu.Lock()
	}
	c.now = end
	c.mu.Unlock()
}

type fakePanel struct {
	at          Rect
	interactive bool
	keyboard    bool
	closed      bool
	hovering    bool
	shown       Snapshot
	renders     int
}

func (p *fakePanel) Place(r Rect)           { p.at = r }
func (p *fakePanel) SetInteractive(on bool) { p.interactive = on }
func (p *fakePanel) SetKeyboard(on bool)    { p.keyboard = on }
func (p *fakePanel) Render(s Snapshot)      { p.shown = s; p.renders++ }
func (p *fakePanel) Hover(_ Point, on bool) { p.hovering = on }
func (p *fakePanel) Close()                 { p.closed = true }

type fakeDesk struct {
	panels map[uint32]*fakePanel
	cursor Point
	zones  []Rect
}

func (d *fakeDesk) Open(disp Display) Panel {
	p := &fakePanel{}
	d.panels[disp.ID] = p
	return p
}
func (d *fakeDesk) Cursor() (Point, bool) { return d.cursor, true }
func (d *fakeDesk) Watch(zones []Rect)    { d.zones = zones }

var (
	laptop  = Screen{ID: 1, Frame: Rect{W: 1512, H: 982}, SafeTop: 32, EarLeft: 663, EarRight: 663}
	away    = Point{X: 300, Y: 600}
	onNotch = Point{X: 756, Y: 5}
)

type rig struct {
	*Controller
	t        *testing.T
	desk     *fakeDesk
	clock    *fakeClock
	fallback chan Notice
}

func newRig(t *testing.T, mode Mode) *rig {
	t.Helper()
	r := &rig{
		t:        t,
		desk:     &fakeDesk{panels: map[uint32]*fakePanel{}, cursor: away},
		clock:    &fakeClock{now: time.UnixMilli(1_000_000)},
		fallback: make(chan Notice, 4),
	}
	r.Controller = New(Options{Desk: r.desk, Clock: r.clock, Fallback: func(n Notice) { r.fallback <- n }})
	r.SetMode(mode)
	r.SetDisplays(Displays([]Screen{laptop}))
	return r
}

func (r *rig) panel() *fakePanel { return r.desk.panels[1] }

func (r *rig) move(p Point) {
	r.desk.cursor = p
	r.PointerMoved(p)
}

func (r *rig) alert() *Alert {
	r.t.Helper()
	a := r.panel().shown.Alert
	if a == nil {
		r.t.Fatal("no alert on show")
	}
	return a
}

func approval(tag, session string) Notice {
	return Notice{
		Tag: tag, Kind: KindApproval, Title: "Needs your approval", SessionID: session,
		Actions: []NoticeAction{{Label: "Deny", Tone: ToneDanger}, {Label: "Allow", Tone: TonePrimary}},
	}
}

func done(session string, send func(string) error) Notice {
	return Notice{Tag: "done-" + session, Kind: KindDone, Title: "Finished", Name: "Fix login", SessionID: session, Send: send}
}

func sent(string) error { return nil }

func TestShowNeedsANotchNobodyIsLookingPast(t *testing.T) {
	r := newRig(t, Always)
	if !r.Show(done("s1", nil)) {
		t.Fatal("a notch in view shows it")
	}
	r.SetInFront(true)
	if r.Show(done("s2", nil)) {
		t.Fatal("Qterm in front: not in the notch")
	}
	if r.panel().shown.Alert != nil {
		t.Fatal("the notch is empty while Qterm is in front")
	}
	preview := approval("preview", "")
	preview.Force = true
	if !r.Show(preview) {
		t.Fatal("a forced notice shows anyway")
	}
	r.SetInFront(false)
	r.SetMode(Off)
	if r.Show(done("s3", nil)) {
		t.Fatal("off shows nothing")
	}
	r.SetMode(Always)
	r.SetDisplays(nil)
	if r.Show(done("s4", nil)) {
		t.Fatal("no notch, nothing to show it on")
	}
	if !r.panel().closed {
		t.Fatal("a display that went takes its panel with it")
	}
}

func TestAlertLeavesByItselfAndApprovalStaysPending(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", nil))
	r.clock.advance(stays[KindDone])
	if r.panel().shown.Alert != nil || len(r.panel().shown.Pending) != 0 {
		t.Fatal("a finished turn goes for good")
	}
	r.Show(approval("a", "s1"))
	r.clock.advance(stays[KindApproval])
	if r.panel().shown.Alert != nil {
		t.Fatal("the alert shrinks back")
	}
	if len(r.panel().shown.Pending) != 1 {
		t.Fatal("an unanswered approval stays in the list")
	}
	r.Withdraw("a")
	if len(r.panel().shown.Pending) != 0 {
		t.Fatal("answered elsewhere: gone")
	}
}

func TestReadingAnAlertHoldsIt(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", nil))
	r.Drawn(1, Size{W: 392, H: 120})
	r.move(Point{X: 700, Y: 80})
	if !r.panel().interactive || !r.panel().shown.Held {
		t.Fatal("under the pointer it can be clicked and stays")
	}
	r.clock.advance(time.Minute)
	if r.panel().shown.Alert == nil {
		t.Fatal("it left while being read")
	}
	r.move(away)
	if r.panel().interactive {
		t.Fatal("clicks go by again")
	}
	r.clock.advance(stays[KindDone])
	if r.panel().shown.Alert != nil {
		t.Fatal("it leaves once the pointer has")
	}
}

func TestAlmostExpiredAlertStaysAMomentAfterReading(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", nil))
	r.Drawn(1, Size{W: 392, H: 120})
	r.clock.advance(stays[KindDone] - 100*time.Millisecond)
	r.move(onNotch)
	r.move(away)
	r.clock.advance(afterRead - time.Millisecond)
	if r.panel().shown.Alert == nil {
		t.Fatal("it went the moment the pointer left")
	}
	r.clock.advance(time.Millisecond)
	if r.panel().shown.Alert != nil {
		t.Fatal("it should be gone now")
	}
}

func TestHoverOpensAndLeavingCloses(t *testing.T) {
	r := newRig(t, Always)
	r.move(onNotch)
	r.clock.advance(openDelay - time.Millisecond)
	if r.panel().shown.Expanded {
		t.Fatal("too soon")
	}
	r.clock.advance(time.Millisecond)
	if !r.panel().shown.Expanded || !r.panel().interactive {
		t.Fatal("resting on the notch opens it")
	}
	r.Drawn(1, Size{W: 412, H: 200})
	r.move(away)
	r.clock.advance(closeDelay / 2)
	r.move(Point{X: 756, Y: 150})
	r.clock.advance(time.Second)
	if !r.panel().shown.Expanded {
		t.Fatal("slipping off for a moment keeps it open")
	}
	r.move(away)
	r.clock.advance(closeDelay)
	if r.panel().shown.Expanded || r.panel().interactive {
		t.Fatal("leaving closes it")
	}
}

func TestSweepingOverDoesNotOpen(t *testing.T) {
	r := newRig(t, Always)
	r.move(onNotch)
	r.move(away)
	r.clock.advance(time.Second)
	if r.panel().shown.Expanded {
		t.Fatal("a sweep opened it")
	}
}

func TestNotificationsModeSleepsUntilNeeded(t *testing.T) {
	r := newRig(t, Notifications)
	r.SetActivity(Activity{Running: []Row{{SessionID: "s1"}}})
	if len(r.desk.zones) != 0 {
		t.Fatal("nothing waits: the pointer isn't even followed")
	}
	r.move(onNotch)
	r.clock.advance(time.Second)
	if r.panel().shown.Expanded {
		t.Fatal("it opened with nothing to say")
	}
	r.SetActivity(Activity{Waiting: []Row{{SessionID: "s1"}}})
	r.clock.advance(time.Second)
	if !r.panel().shown.Expanded {
		t.Fatal("an agent waiting makes it answer")
	}
	r.SetActivity(Activity{})
	if r.panel().shown.Expanded {
		t.Fatal("nothing waits any more: folded away")
	}
}

func TestInFrontIsInert(t *testing.T) {
	r := newRig(t, Always)
	r.move(onNotch)
	r.clock.advance(openDelay)
	r.SetInFront(true)
	p := r.panel()
	if p.shown.Expanded || p.interactive || len(r.desk.zones) != 0 {
		t.Fatalf("in front: %+v, zones %v", p, r.desk.zones)
	}
}

func TestActionRunsOnceAndDoesNotOpenTheList(t *testing.T) {
	r := newRig(t, Always)
	ran := make(chan string, 2)
	n := approval("a", "s1")
	n.Actions[1].Run = func() { ran <- "allow" }
	r.Show(n)
	r.Drawn(1, Size{W: 392, H: 120})
	r.move(onNotch)
	id := r.alert().ID
	r.Act(id, "1")
	r.Act(id, "1")
	if got := <-ran; got != "allow" {
		t.Fatal(got)
	}
	if len(ran) != 0 || len(r.panel().shown.Pending) != 0 {
		t.Fatal("answered twice, or still pending")
	}
	r.Drawn(1, Size{})
	r.clock.advance(time.Second)
	if r.panel().shown.Expanded {
		t.Fatal("answering must not open the list under the pointer")
	}
	r.move(away)
	r.move(onNotch)
	r.clock.advance(openDelay)
	if !r.panel().shown.Expanded {
		t.Fatal("coming back does")
	}
}

func TestOpeningAnApprovalKeepsItPending(t *testing.T) {
	r := newRig(t, Always)
	opened := make(chan string, 2)
	n := approval("a", "s1")
	n.Open = func() { opened <- "approval" }
	r.Show(n)
	r.Open(r.alert().ID)
	if <-opened != "approval" || r.panel().shown.Alert != nil || len(r.panel().shown.Pending) != 1 {
		t.Fatal("going to look at it is not an answer")
	}
	f := done("s1", nil)
	f.Open = func() { opened <- "done" }
	r.Show(f)
	r.Open(r.alert().ID)
	if <-opened != "done" || r.panel().shown.Alert != nil {
		t.Fatal("a finished turn has been seen")
	}
}

func TestDismissShrinksThenRemoves(t *testing.T) {
	r := newRig(t, Always)
	r.Show(approval("a", "s1"))
	id := r.alert().ID
	r.Dismiss(id)
	if r.panel().shown.Alert != nil || len(r.panel().shown.Pending) != 1 {
		t.Fatal("closing the alert keeps the approval in the list")
	}
	r.move(onNotch)
	r.clock.advance(openDelay)
	r.Dismiss(id)
	if len(r.panel().shown.Pending) != 0 {
		t.Fatal("closing it in the list removes it")
	}
}

func TestKeyboardOnlyWhileTyping(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", sent))
	if r.panel().keyboard {
		t.Fatal("an alert must not take the keyboard")
	}
	r.SetReply(1, ReplyTyping)
	if !r.panel().keyboard {
		t.Fatal("clicking the box takes it")
	}
	r.KeyboardLost(1)
	if r.panel().keyboard {
		t.Fatal("another app has it now")
	}
	r.clock.advance(time.Hour)
	if r.panel().shown.Alert == nil {
		t.Fatal("a half-written reply stays up")
	}
	r.SetReply(1, ReplyTyping)
	r.Reply(r.alert().ID, "go on")
	if r.panel().keyboard || r.panel().shown.Alert != nil {
		t.Fatal("sent: the keyboard goes back and the alert goes")
	}
}

func TestWritingKeepsOtherSessionsOut(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", sent))
	r.SetReply(1, ReplyHeld)
	if r.Show(done("s2", sent)) {
		t.Fatal("another session took the box")
	}
	if r.Show(approval("a", "s1")) {
		t.Fatal("a notice without a box would drop the text")
	}
	next := done("s1", sent)
	next.Title = "Finished again"
	if !r.Show(next) || r.alert().Title != "Finished again" {
		t.Fatal("news from the same session is shown")
	}
	r.Seen("s1")
	if r.panel().shown.Alert == nil {
		t.Fatal("looking at the session must not drop the reply")
	}
	r.Forget("s1")
	if r.panel().shown.Alert != nil {
		t.Fatal("the session is gone, and its alert with it")
	}
}

func TestSeenKeepsApprovals(t *testing.T) {
	r := newRig(t, Always)
	r.Show(approval("a", "s1"))
	r.Seen("s1")
	if len(r.panel().shown.Pending) != 1 {
		t.Fatal("looking isn't answering")
	}
	r.Show(done("s1", nil))
	r.Seen("s1")
	if r.panel().shown.Alert != nil {
		t.Fatal("a finished turn has been seen")
	}
}

// waitFor lets a reply's goroutine finish.
func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	for range 200 {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("timed out")
}

func (r *rig) current() *Alert {
	s, _ := r.Snapshot(1)
	return s.Alert
}

func TestFailedReplyComesBackWithItsText(t *testing.T) {
	r := newRig(t, Always)
	r.Show(done("s1", func(string) error { return errors.New("The agent is gone.") }))
	r.SetInFront(true)
	r.SetInFront(false)
	r.Reply(r.alert().ID, "  go on ")
	waitFor(t, func() bool { return r.current() != nil })
	a := r.current()
	if a.Kind != KindError || a.Title != "Fix login: reply not sent" || a.Body != "The agent is gone." {
		t.Fatalf("%+v", a)
	}
	if a.Reply == nil || a.Reply.Draft != "go on" || a.DurationMs != 0 {
		t.Fatalf("the text must come back and stay: %+v", a)
	}
	if r.Show(done("s2", sent)) {
		t.Fatal("nothing may replace unsent text")
	}
}

func TestFailedReplyWaitsForTheBox(t *testing.T) {
	r := newRig(t, Always)
	release := make(chan struct{})
	r.Show(done("s1", func(string) error { <-release; return errors.New("no") }))
	r.Reply(r.alert().ID, "first")
	r.Show(done("s2", sent))
	r.SetReply(1, ReplyHeld)
	close(release)
	waitFor(t, func() bool {
		r.mu.Lock()
		defer r.mu.Unlock()
		return len(r.unsent) == 1
	})
	if r.current().SessionID != "s2" {
		t.Fatal("it took the box from the reply being written")
	}
	r.Dismiss(r.current().ID)
	if a := r.current(); a == nil || a.Reply == nil || a.Reply.Draft != "first" {
		t.Fatalf("%+v", a)
	}
}

func TestFailedReplyWithoutANotchIsToldOtherwise(t *testing.T) {
	r := newRig(t, Always)
	release := make(chan struct{})
	r.Show(done("s1", func(string) error { <-release; return errors.New("no") }))
	r.Reply(r.alert().ID, "first")
	r.SetDisplays(nil)
	close(release)
	select {
	case n := <-r.fallback:
		if n.Reply.Draft != "first" {
			t.Fatalf("%+v", n)
		}
	case <-time.After(time.Second):
		t.Fatal("the user was never told")
	}
}

func TestRendersOnlyOnChange(t *testing.T) {
	r := newRig(t, Always)
	a := Activity{Running: []Row{{SessionID: "s1", Name: "One"}}}
	r.SetActivity(a)
	n := r.panel().renders
	r.SetActivity(Activity{Running: slices.Clone(a.Running)})
	r.move(away)
	if r.panel().renders != n {
		t.Fatal("drew the same thing again")
	}
}

type fakeFeed struct {
	activity Activity
	changed  func()
	stopped  bool
}

func (f *fakeFeed) Activity() Activity { return f.activity }
func (f *fakeFeed) Subscribe(fn func()) func() {
	f.changed = fn
	return func() { f.stopped = true }
}

func TestFollowGathersBursts(t *testing.T) {
	r := newRig(t, Always)
	f := &fakeFeed{activity: Activity{Running: []Row{{SessionID: "s1"}}}}
	stop := r.Follow(f)
	if len(r.panel().shown.Activity.Running) != 1 {
		t.Fatal("starts from what is already going on")
	}
	n := r.panel().renders
	f.changed()
	f.activity = Activity{Done: []Row{{SessionID: "s1"}}}
	f.changed()
	f.changed()
	r.clock.advance(feedSettle)
	if r.panel().renders != n+1 || len(r.panel().shown.Activity.Done) != 1 {
		t.Fatal("a burst is one redraw, of the latest")
	}
	f.changed()
	stop()
	f.activity = Activity{}
	r.clock.advance(time.Second)
	if !f.stopped || len(r.panel().shown.Activity.Done) != 1 {
		t.Fatal("stopped feeds change nothing")
	}
}

func TestAnsweringOneApprovalShowsTheNext(t *testing.T) {
	r := newRig(t, Always)
	r.Show(approval("a", "s1"))
	r.Show(approval("b", "s2"))
	r.Show(approval("c", "s3"))
	r.Act(r.alert().ID, "1")
	if got := r.alert().SessionID; got != "s1" {
		t.Fatalf("the one that waited longest, got %s", got)
	}
	r.Act(r.alert().ID, "1")
	r.Act(r.alert().ID, "1")
	if r.panel().shown.Alert != nil || len(r.panel().shown.Pending) != 0 {
		t.Fatal("all answered")
	}
}

func TestAnActionThatOpensLeavesTheApprovalWaiting(t *testing.T) {
	r := newRig(t, Always)
	n := approval("a", "s1")
	opened := make(chan struct{}, 1)
	n.Open = func() { opened <- struct{}{} }
	n.Actions[1] = NoticeAction{Label: "Open", Opens: true}
	r.Show(n)
	r.Act(r.alert().ID, "1")
	<-opened
	if r.panel().shown.Alert != nil || len(r.panel().shown.Pending) != 1 {
		t.Fatalf("%+v", r.panel().shown)
	}
}
