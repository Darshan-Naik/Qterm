//go:build !engine

package main

import (
	"errors"
	"path/filepath"
	"testing"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notch"
	"qterm/internal/notify"
)

type notchTestPanel struct{ shown notch.Snapshot }

func (p *notchTestPanel) Place(notch.Rect)        {}
func (p *notchTestPanel) SetInteractive(bool)     {}
func (p *notchTestPanel) SetKeyboard(bool)        {}
func (p *notchTestPanel) Render(s notch.Snapshot) { p.shown = s }
func (p *notchTestPanel) Hover(notch.Point, bool) {}
func (p *notchTestPanel) Close()                  {}

type notchTestDesk struct{ panel *notchTestPanel }

func (d notchTestDesk) Open(notch.Display) notch.Panel { return d.panel }
func (d notchTestDesk) Cursor() (notch.Point, bool)    { return notch.Point{X: 5, Y: 900}, true }
func (d notchTestDesk) Watch([]notch.Rect)             {}

func newNotchTestApp(t *testing.T) (*App, *badgePoster, *notchTestPanel) {
	t.Helper()
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	t.Cleanup(store.Close)
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "s1", Name: "Fix login", View: "chat", AdapterID: "claude"},
			{ID: "term", Name: "Shell", AdapterID: "plain"},
			{ID: "bot-s1", Name: "Scout", View: "chat", AdapterID: "claude", BotID: "b1"},
			{ID: "w1", Name: "Worker", View: "chat", AdapterID: "claude"},
		}
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", Color: "#ff0000", SessionID: "bot-s1"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: "w1", Status: "running"}}
	})
	poster := &badgePoster{}
	a := &App{store: store, poster: poster}
	a.chat = chat.NewManager(func(ev chat.Event) { a.noteChatEvent(ev) }, func(string, string, chat.Delivery) error { return nil })
	a.chat.SetTurnObserver(a.onChatTurn)
	trackActivity(a)
	p := &notchTestPanel{}
	a.notch = notch.New(notch.Options{Desk: notchTestDesk{panel: p}})
	a.notch.SetMode(notch.Always)
	a.notch.SetDisplays([]notch.Display{{ID: 1, Frame: notch.Rect{W: 1512, H: 982}, Center: 756}})
	return a, poster, p
}

func TestAnnouncementsGoToOnePlace(t *testing.T) {
	a, poster, p := newNotchTestApp(t)
	a.notifyKind(notify.KindTaskComplete, "s1", "finished", "All done.")
	if p.shown.Alert == nil || p.shown.Alert.Title != "Fix login finished" || p.shown.Alert.Kind != notch.KindDone {
		t.Fatalf("notch: %+v", p.shown.Alert)
	}
	if p.shown.Alert.Reply == nil || p.shown.Alert.Reply.AdapterID != "claude" {
		t.Fatal("a finished agent can be answered")
	}
	if len(poster.posted) != 0 {
		t.Fatal("said twice")
	}

	a.notch.SetInFront(true)
	poster.active = true
	a.notifyKind(notify.KindTaskComplete, "s1", "finished", "All done.")
	if len(poster.posted) != 0 {
		t.Fatal("with the app active in front no macOS notification should post")
	}
}

func TestReplyReachesTheChatOrComesBack(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	sent := make(chan string, 1)
	fail := false
	a.chat = chat.NewManager(func(ev chat.Event) { a.noteChatEvent(ev) }, func(_, prompt string, _ chat.Delivery) error {
		if fail {
			return errors.New("The agent is gone.")
		}
		sent <- prompt
		return nil
	})
	a.noteAttention("s1", "", "Which port?")
	a.announce(announcement{tag: "x", kind: notch.KindInput, title: "Which port?", sessionID: "s1", reply: true})
	a.ReplyFromNotch(a.GetNotchSnapshot(1).Alert.ID, "3000")
	if got := <-sent; got != "3000" {
		t.Fatalf("sent %q", got)
	}
	waitFor(t, "the session to stop waiting", func() bool { return len(a.listUnread()) == 0 })

	fail = true
	a.chat.SetWorking("s1", false)
	a.announce(announcement{tag: "x", kind: notch.KindInput, title: "Which host?", sessionID: "s1", reply: true})
	a.ReplyFromNotch(a.GetNotchSnapshot(1).Alert.ID, "localhost")
	waitFor(t, "the reply to come back", func() bool {
		al := a.GetNotchSnapshot(1).Alert
		return al != nil && al.Kind == notch.KindError && al.Reply != nil && al.Reply.Draft == "localhost"
	})
}

func TestWaitingAgentCanBeAnswered(t *testing.T) {
	a, _, p := newNotchTestApp(t)
	a.notifyKind(notify.KindNeedsInput, "s1", "needs input", "Which port?")
	if al := p.shown.Alert; al == nil || al.Kind != notch.KindInput || al.Reply == nil {
		t.Fatalf("an agent waiting on the user takes a reply: %+v", al)
	}
	a.notifyKind(notify.KindCommandDone, "s1", "command finished", "Ran for 20 seconds.")
	if al := p.shown.Alert; al == nil || al.Reply != nil {
		t.Fatalf("a finished command takes none: %+v", al)
	}
}

func TestPlainTerminalCannotBeAnswered(t *testing.T) {
	a, _, p := newNotchTestApp(t)
	a.notifyKind(notify.KindTaskComplete, "term", "finished", "x")
	if p.shown.Alert == nil || p.shown.Alert.Reply != nil {
		t.Fatalf("%+v", p.shown.Alert)
	}
}

func TestOnlyWhatABotSaysIsAnnounced(t *testing.T) {
	a, poster, p := newNotchTestApp(t)
	turn := func(id, reply string) {
		a.onChatTurn(chat.TurnEvent{SessionID: id, Working: true})
		a.onChatTurn(chat.TurnEvent{SessionID: id, Reply: reply})
	}
	turn("bot-s1", "—")
	turn("bot-s1", "")
	if p.shown.Alert != nil || len(poster.posted) != 0 {
		t.Fatalf("announced: %+v %+v", p.shown.Alert, poster.posted)
	}
	turn("bot-s1", "## The build is green\nand more")
	said := p.shown.Alert
	if said == nil || said.Title != "Scout" || said.Body != "The build is green" {
		t.Fatalf("%+v", said)
	}
	turn("w1", "Done.")
	a.notifyKind(notify.KindNeedsInput, "w1", "needs input", "x")
	if al := p.shown.Alert; al == nil || al.ID != said.ID || len(poster.posted) != 0 {
		t.Fatalf("a worker reports to its bot: %+v %+v", al, poster.posted)
	}
	a.approvalAdded("w1", chat.Approval{ID: "a1", Title: "Run rm"})
	if al := p.shown.Alert; al == nil || al.Kind != notch.KindApproval || al.SessionID != "w1" {
		t.Fatal("a worker's approval is the user's to settle")
	}
}

func TestApprovalsAreShownOneAfterTheOther(t *testing.T) {
	a, _, p := newNotchTestApp(t)
	a.approvalAdded("s1", chat.Approval{ID: "a1", Title: "Run one"})
	a.approvalAdded("s1", chat.Approval{ID: "a2", Title: "Pick a plan", Plan: &chat.Plan{Text: "x"}})
	al := p.shown.Alert
	if al == nil || al.Body != "Run one" || len(al.Actions) != 2 || al.Reply != nil {
		t.Fatalf("%+v", al)
	}
	a.SetFocusedSession("s1")
	if len(p.shown.Pending) != 1 {
		t.Fatal("looking at it isn't answering it")
	}
	a.approvalSettled("s1", "a1", true)
	al = p.shown.Alert
	if al == nil || al.Body != "Pick a plan" || len(al.Actions) != 2 || al.Actions[1].Label != "Open" {
		t.Fatalf("the next one, which needs the app: %+v", al)
	}
	a.approvalSettled("s1", "a2", true)
	if p.shown.Alert != nil || len(p.shown.Pending) != 0 {
		t.Fatal("all answered")
	}
}

func TestNotchFeedLeavesOutABotsOwnBusiness(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	feed, changes := notchFeed{a}, 0
	defer feed.Subscribe(func() { changes++ })()
	for _, id := range []string{"s1", "bot-s1", "w1"} {
		a.chat.SetWorking(id, true)
	}
	if changes != 3 {
		t.Fatalf("told of %d changes", changes)
	}
	if got := feed.Activity(); len(got.Running) != 1 || got.Running[0].SessionID != "s1" {
		t.Fatalf("%+v", got)
	}
	if b := a.notchBots(); len(b) != 1 || b[0].Running != 1 || b[0].Waiting != 0 {
		t.Fatalf("%+v", b)
	}
	a.approvalAdded("w1", chat.Approval{ID: "a1", Title: "Run rm"})
	if got := feed.Activity(); len(got.Waiting) != 1 || got.Waiting[0].SessionID != "w1" {
		t.Fatalf("%+v", got)
	}
	if b := a.notchBots(); b[0].Running != 0 || b[0].Waiting != 1 {
		t.Fatalf("%+v", b)
	}
}

func TestSaveNotchMode(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	for _, tt := range []struct{ save, stored, mode string }{
		{config.NotchOff, config.NotchOff, config.NotchOff},
		{config.NotchNotifications, config.NotchNotifications, config.NotchNotifications},
		{"nonsense", "", config.DefaultNotchMode},
	} {
		if err := a.SaveNotchMode(tt.save); err != nil {
			t.Fatal(err)
		}
		if got := a.store.Get().NotchMode; got != tt.stored {
			t.Errorf("%s stored as %q", tt.save, got)
		}
		if got := a.notchMode(); got != tt.mode {
			t.Errorf("%s reads as %q", tt.save, got)
		}
	}
}
