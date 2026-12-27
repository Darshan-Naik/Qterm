package main

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/managed"
	ptymgr "qterm/internal/pty"
)

func TestGuardUserInput_BotWorker(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: "worker", Status: "running", CreatedAt: time.Now()}}
	})
	if err := a.guardUserInput("worker"); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected refusal, got %v", err)
	}
	if err := a.guardUserLifecycle("bot"); err == nil {
		t.Fatal("bot own session should refuse lifecycle")
	}
	if err := a.guardUserInput("bot"); err != nil {
		t.Fatalf("bot own session may receive input: %v", err)
	}
}

func TestWriteSession_RespectsManagedLock(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{
		store: store,
		pty:   ptymgr.NewManager("/bin/sh", nil, nil),
	}
	sess, err := a.pty.Create(ptymgr.CreateOpts{ID: "worker", Name: "w", Cwd: t.TempDir()})
	if err != nil {
		t.Skipf("pty unavailable: %v", err)
	}
	defer func() { _ = a.pty.Kill(sess.ID) }()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: sess.ID, Status: "running", CreatedAt: time.Now()}}
	})
	if err := a.WriteSession(sess.ID, "x"); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("expected refusal, got %v", err)
	}
}
