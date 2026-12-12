package main

import (
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
)

func TestBotJobCancelTakeOverClear(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{
			ID: "b1", Name: "Scout", Soul: "Helpful", SessionID: "bot",
			AdapterID: "agent", Color: "#5B8DEF", CreatedAt: time.Now(),
		}}
		cfg.BotJobs = []config.BotJobMeta{{
			ID: "j1", BotID: "b1", Title: "Lint", SessionID: "worker",
			Status: bots.JobRunning, CreatedAt: time.Now(), StartedAt: time.Now().UnixMilli(),
		}}
	})

	updated, err := a.UpdateBot("b1", bots.Input{Name: "Scout 2", Purpose: "Watch", Soul: "Quiet"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Name != "Scout 2" || updated.Soul != "Quiet" {
		t.Fatalf("update: %+v", updated)
	}

	if err := a.CancelBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	got := a.BotJobForSession("worker")
	if got == nil || got.Status != bots.JobCancelled {
		t.Fatalf("cancel: %+v", got)
	}
	if err := a.ClearBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	if a.BotJobForSession("worker") != nil {
		t.Fatal("expected cleared")
	}

	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{
			ID: "j2", BotID: "b1", Title: "Mine", SessionID: "worker-2",
			Status: bots.JobRunning, CreatedAt: time.Now(),
		})
	})
	sid, err := a.TakeOverBotJob("j2")
	if err != nil || sid != "worker-2" {
		t.Fatalf("takeover: %q %v", sid, err)
	}
	if a.BotJobForSession("worker-2") != nil {
		t.Fatal("job should be gone after take-over")
	}
}

func TestStopAllBotJobs(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{
			{ID: "j1", BotID: "b1", SessionID: "w1", Status: bots.JobRunning, CreatedAt: time.Now()},
			{ID: "j2", BotID: "b1", SessionID: "w2", Status: bots.JobQueued, CreatedAt: time.Now()},
			{ID: "j3", BotID: "b1", SessionID: "w3", Status: bots.JobDone, CreatedAt: time.Now()},
		}
	})
	if err := a.StopAllBotJobs("b1"); err != nil {
		t.Fatal(err)
	}
	live := 0
	for _, j := range a.ListBotJobs() {
		if j.BotID == "b1" && bots.LiveJob(j.Status) {
			live++
		}
	}
	if live != 0 {
		t.Fatalf("still live: %d", live)
	}
}
