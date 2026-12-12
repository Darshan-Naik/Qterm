package main

import (
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
)

func TestBotWantsBubble(t *testing.T) {
	if botWantsBubble(config.BotMeta{}) {
		t.Fatal("nil ShowBubble should be off")
	}
	on := true
	off := false
	if !botWantsBubble(config.BotMeta{ShowBubble: &on}) {
		t.Fatal("explicit true should show")
	}
	if botWantsBubble(config.BotMeta{ShowBubble: &off}) {
		t.Fatal("explicit false should hide")
	}
}

func TestSnapshotBotMoodExpiry(t *testing.T) {
	a := &App{}
	past := &config.BotExpression{Mood: "happy", Until: time.Now().UnixMilli() - 1000}
	b := config.BotMeta{ID: "b1", Name: "Scout", Color: "#abc", Expression: past}
	if mood := a.botMood(b); mood != "" {
		t.Fatalf("expired mood should clear, got %q", mood)
	}
	live := &config.BotExpression{Mood: "curious", Until: time.Now().UnixMilli() + 60_000}
	b.Expression = live
	if mood := a.botMood(b); mood != "curious" {
		t.Fatalf("live mood: %q", mood)
	}
}

func TestBotJobStatsAndShowBubble(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{
			ID: "b1", Name: "Scout", SessionID: "bot", Color: "#5B8DEF", CreatedAt: time.Now(),
		}}
		cfg.BotJobs = []config.BotJobMeta{
			{ID: "j1", BotID: "b1", Status: bots.JobRunning, CreatedAt: time.Now()},
			{ID: "j2", BotID: "b1", Status: bots.JobNeedsYou, CreatedAt: time.Now()},
			{ID: "j3", BotID: "b1", Status: bots.JobDone, CreatedAt: time.Now()},
			{ID: "j4", BotID: "b2", Status: bots.JobRunning, CreatedAt: time.Now()},
		}
	})
	a := &App{store: store}
	live, needs, waiting := a.botJobStats("b1")
	if live != 2 || needs != 1 || waiting == nil || waiting.ID != "j2" {
		t.Fatalf("got live=%d needs=%d waiting=%+v", live, needs, waiting)
	}

	if err := a.SetBotShowBubble("b1", true); err != nil {
		t.Fatal(err)
	}
	b, ok := a.botByID("b1")
	if !ok || !botWantsBubble(b) {
		t.Fatalf("expected show bubble on: %+v", b)
	}
	snap, err := a.GetBotOverlay("b1")
	if err != nil || !snap.ShowBubble || snap.LiveJobs != 2 || !snap.NeedsYou || snap.NeedsYouJobs != 1 {
		t.Fatalf("snapshot: %+v %v", snap, err)
	}
	if snap.Note == nil || snap.Note.Kind != "needs-you" || snap.Note.Text == "" {
		t.Fatalf("expected a needs-you note: %+v", snap.Note)
	}
	if err := a.SaveBotBubblePosition("b1", 40, 80); err != nil {
		t.Fatal(err)
	}
	b, _ = a.botByID("b1")
	if b.BubbleX == nil || b.BubbleY == nil || *b.BubbleX != 40 || *b.BubbleY != 80 {
		t.Fatalf("position not saved: %+v", b)
	}
	if err := a.SetBotMood("b1", "focused", 5000); err != nil {
		t.Fatal(err)
	}
	if a.botMood(mustBot(a, "b1")) != "focused" {
		t.Fatal("mood not set")
	}
}

func mustBot(a *App, id string) config.BotMeta {
	b, ok := a.botByID(id)
	if !ok {
		panic("missing bot")
	}
	return b
}
