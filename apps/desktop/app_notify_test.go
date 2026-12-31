package main

import (
	"path/filepath"
	"sync"
	"testing"
	"time"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notify"
	"qterm/internal/osc133"
)

// badgePoster records what it is asked, from any goroutine as the real one is.
type badgePoster struct {
	mu      sync.Mutex
	active  bool
	badge   int
	posted  []notify.Note
	removed []string
}

func (p *badgePoster) RequestAuth() {}
func (p *badgePoster) Post(n notify.Note) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.posted = append(p.posted, n)
}
func (p *badgePoster) sent() []notify.Note {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]notify.Note(nil), p.posted...)
}
func (p *badgePoster) Remove(ids ...string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.removed = append(p.removed, ids...)
}
func (p *badgePoster) SetBadge(n int)                       { p.mu.Lock(); defer p.mu.Unlock(); p.badge = n }
func (p *badgePoster) SetOnActivate(notify.ActivateHandler) {}
func (p *badgePoster) SetOnActiveChange(func())             {}
func (p *badgePoster) SetOnAnswer(notify.AnswerHandler)     {}
func (p *badgePoster) AppActive() bool                      { return p.active }
func (p *badgePoster) BringToFront()                        {}

func TestMarkWaitingBadgesBackgroundFocus(t *testing.T) {
	p := &badgePoster{active: false}
	a := trackActivity(&App{poster: p, focusedSessionID: "s1"})
	block(a, "s1")
	if p.badge != 1 {
		t.Fatalf("background badge = %d, want 1", p.badge)
	}
	p.active = true
	a.refreshBadge()
	if p.badge != 0 {
		t.Fatalf("front badge = %d, want 0", p.badge)
	}
}

func TestMarkWaitingHiddenWindowBadges(t *testing.T) {
	p := &badgePoster{active: true}
	a := trackActivity(&App{poster: p, focusedSessionID: "s1", windowHidden: true})
	block(a, "s1")
	if p.badge != 1 {
		t.Fatalf("hidden badge = %d, want 1", p.badge)
	}
}

func TestAckSessionAttentionClearsWaiting(t *testing.T) {
	p := &badgePoster{active: false}
	a := trackActivity(&App{poster: p})
	a.noteAttention("s1", "", "needs you")
	if p.badge != 1 {
		t.Fatalf("badge = %d, want 1", p.badge)
	}
	a.AckSessionAttention("s1")
	if p.badge != 0 {
		t.Fatalf("badge after ack = %d, want 0", p.badge)
	}
	if len(a.listUnread()) != 0 {
		t.Fatalf("unread after ack: %#v", a.listUnread())
	}
	if len(p.removed) == 0 {
		t.Fatal("expected ack to remove delivered notifications for the session")
	}
}

func TestHiddenWindowStillPostsNotificationWhenAppActive(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s1", Name: "Builder"}}
	})

	p := &badgePoster{active: true}
	a := trackActivity(&App{
		store:            store,
		poster:           p,
		focusedSessionID: "s1",
		windowHidden:     true,
	})

	block(a, "s1")
	if len(p.posted) != 1 {
		t.Fatalf("posted = %d, want 1 when window is hidden", len(p.posted))
	}
	if p.posted[0].ID != "needs_input-s1" {
		t.Fatalf("tag = %q, want needs_input-s1", p.posted[0].ID)
	}
	if p.posted[0].Title != "Builder needs input" {
		t.Fatalf("title = %q, want 'Builder needs input'", p.posted[0].Title)
	}
	if p.badge != 1 {
		t.Fatalf("badge = %d, want 1", p.badge)
	}
}

func TestFocusedVisibleSessionSuppressesNotification(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()

	p := &badgePoster{active: true}
	a := trackActivity(&App{
		store:            store,
		poster:           p,
		focusedSessionID: "s1",
		windowHidden:     false,
	})

	// Same focused session in a visible front window -> suppressed.
	finishTurn(a, "s1")
	if len(p.posted) != 0 {
		t.Fatalf("expected 0 notifications for focused session, got %d", len(p.posted))
	}

	// Unfocused session while app is front -> also suppressed while app is active.
	finishTurn(a, "s2")
	if len(p.posted) != 0 {
		t.Fatalf("expected 0 notifications while app is active, got %d", len(p.posted))
	}
}

func TestNotificationPreferencesAreRespected(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()

	p := &badgePoster{active: false}
	a := trackActivity(&App{
		store:  store,
		poster: p,
	})

	if err := a.SaveNotifyPrefs(false, false, 8); err != nil {
		t.Fatalf("SaveNotifyPrefs: %v", err)
	}
	block(a, "s1")
	a.maybeNotifyCommand("s1", osc133.Result{Duration: 20 * time.Second})
	if len(p.posted) != 0 {
		t.Fatalf("expected 0 notifications when prefs disabled, got %d", len(p.posted))
	}
}

func TestOnChatTurnNotifiesOnFinishInBackground(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "s1", Name: "Reviewer", View: "chat", AdapterID: "claude"},
			{ID: "w1", Name: "Worker", View: "chat", AdapterID: "claude"},
		}
		cfg.Bots = []config.BotMeta{
			{ID: "b1", Name: "Scout", SessionID: "bot-s1"},
		}
		cfg.BotJobs = []config.BotJobMeta{
			{ID: "j1", BotID: "b1", SessionID: "w1", Status: "running"},
		}
	})

	p := &badgePoster{active: false}
	a := trackActivity(&App{
		store:  store,
		poster: p,
	})

	a.onChatTurn(chat.TurnEvent{SessionID: "s1", Working: true})
	a.onChatTurn(chat.TurnEvent{SessionID: "s1", Working: false, Reply: "All checks pass.\nMore details."})
	if len(p.posted) != 1 {
		t.Fatalf("posted = %d, want 1", len(p.posted))
	}
	if p.posted[0].Title != "Reviewer finished" {
		t.Fatalf("title = %q, want 'Reviewer finished'", p.posted[0].Title)
	}
	if p.posted[0].Body != "All checks pass." {
		t.Fatalf("body = %q, want 'All checks pass.'", p.posted[0].Body)
	}

	// Headless bot worker turns report to their bot instead of firing a user banner.
	a.onChatTurn(chat.TurnEvent{SessionID: "w1", Working: false, Reply: "Done."})
	if len(p.posted) != 1 {
		t.Fatalf("bot worker should not post banner, posted = %d", len(p.posted))
	}
}

func TestApprovalBannerAnswersPlainPermissionsOnly(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s1", Name: "Builder", View: "chat", AdapterID: "claude"}}
	})
	p := &badgePoster{active: false}
	a := trackActivity(&App{
		store:  store,
		poster: p,
	})
	a.chat = chat.NewManager(nil, nil)
	a.approvalAdded("s1", chat.Approval{ID: "a1", ToolName: "Bash", Title: "Run npm test"})
	if len(p.posted) != 1 || p.posted[0].Title != "Builder needs your approval" || p.posted[0].Body != "Run npm test" || p.posted[0].ApprovalID != "a1" {
		t.Fatalf("permission banner: %+v", p.posted)
	}
	a.approvalSettled("s1", "a1", true)
	a.approvalAdded("s1", chat.Approval{ID: "a2", Title: "Plan", Plan: &chat.Plan{Text: "x"}})
	if len(p.posted) != 2 || p.posted[1].Answers != notify.AnswersInApp {
		t.Fatalf("a plan banner opens the app or turns it down: %+v", p.posted)
	}
}
