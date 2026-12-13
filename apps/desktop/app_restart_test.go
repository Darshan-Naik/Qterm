package main

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
	"qterm/internal/scrollback"
)

func TestRestartSessionRespawnsAndPreservesMetaAndScrollback(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })

	sb, err := scrollback.NewStore(filepath.Join(store.DataDir(), "scrollback"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { sb.Close() })

	a := &App{store: store, scrollback: sb}
	a.pty = ptymgr.NewManager("/bin/sh", a.onPtyData, a.onPtyExit)
	t.Cleanup(func() {
		a.shuttingDown = true
		a.pty.CloseAll()
	})

	workDir := t.TempDir()
	sessionID := "restart-sess-1"
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{
			ID:        sessionID,
			Name:      "Keep Me",
			ProjectID: "proj-1",
			Cwd:       workDir,
			Pinned:    true,
			CreatedAt: time.Now().Add(-time.Minute),
		}}
	})
	sb.Append(sessionID, []byte("prior scrollback line\r\n"))

	// Case 1: Dead PTY (no live PTY registered, meta still in store).
	if err := a.RestartSession(sessionID); err != nil {
		t.Fatalf("RestartSession (dead PTY): %v", err)
	}
	s1, ok := a.pty.Get(sessionID)
	if !ok || s1 == nil {
		t.Fatal("expected live PTY after restarting dead session")
	}
	if s1.Cwd != workDir || s1.Name != "Keep Me" || !s1.Pinned {
		t.Fatalf("unexpected respawned session: %+v", s1)
	}
	if data, _ := sb.Snapshot(sessionID); !strings.Contains(string(data), "prior scrollback line") {
		t.Fatalf("expected scrollback preserved, got %q", string(data))
	}

	// Case 2: Live PTY replaced cleanly without losing meta or scrollback.
	if err := a.RestartSession(sessionID); err != nil {
		t.Fatalf("RestartSession (live PTY): %v", err)
	}
	s2, ok := a.pty.Get(sessionID)
	if !ok || s2 == nil {
		t.Fatal("expected live PTY after restarting live session")
	}
	if s2 == s1 {
		t.Fatal("expected a fresh PTY session instance")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived || meta.Name != "Keep Me" {
		t.Fatalf("expected preserved non-archived meta, got ok=%v meta=%+v", ok, meta)
	}
	if data, _ := sb.Snapshot(sessionID); !strings.Contains(string(data), "prior scrollback line") {
		t.Fatalf("expected scrollback preserved after live restart, got %q", string(data))
	}
}

func TestParsePanelKeySupportsMultiSession(t *testing.T) {
	base, key, sid, ok := parsePanelKey("session:AbC-123")
	if !ok || base != "session" || key != "session:AbC-123" || sid != "AbC-123" {
		t.Fatalf("got base=%q key=%q sid=%q ok=%v", base, key, sid, ok)
	}
	base, key, sid, ok = parsePanelKey("session")
	if !ok || base != "session" || key != "session" || sid != "" {
		t.Fatalf("legacy session: base=%q key=%q sid=%q ok=%v", base, key, sid, ok)
	}
	if _, _, _, ok := parsePanelKey("session:"); ok {
		t.Fatal("empty session id should be rejected")
	}
	if _, _, _, ok := parsePanelKey("review:123"); ok {
		t.Fatal("non-session suffixed key should be rejected")
	}
}
