package main

import (
	"reflect"
	"testing"
	"time"

	"qterm/internal/config"
)

func TestIdleSessionsSkipsWhatTheUserKeeps(t *testing.T) {
	now := time.Date(2026, 6, 10, 12, 0, 0, 0, time.UTC)
	old := now.Add(-6 * 24 * time.Hour).UnixMilli()
	fresh := now.Add(-time.Hour).UnixMilli()
	list := []idleCandidate{
		{meta: config.SessionMeta{ID: "stale", LastActiveAt: old}},
		{meta: config.SessionMeta{ID: "fresh", LastActiveAt: fresh}},
		{meta: config.SessionMeta{ID: "pinned", LastActiveAt: old, Pinned: true}},
		{meta: config.SessionMeta{ID: "bot", LastActiveAt: old, BotID: "b1"}},
		{meta: config.SessionMeta{ID: "orchestrator", LastActiveAt: old}, locked: true},
		{meta: config.SessionMeta{ID: "open", LastActiveAt: old}, inUse: true},
		{meta: config.SessionMeta{ID: "unstamped"}},
	}
	got := idleSessions(list, now)
	if !reflect.DeepEqual(got, []string{"stale"}) {
		t.Fatalf("idle = %v", got)
	}
}

func TestIdleSessionsKeepsTheLastActiveOne(t *testing.T) {
	now := time.Date(2026, 6, 10, 12, 0, 0, 0, time.UTC)
	list := []idleCandidate{
		{meta: config.SessionMeta{ID: "older", LastActiveAt: now.Add(-9 * 24 * time.Hour).UnixMilli()}},
		{meta: config.SessionMeta{ID: "newest", LastActiveAt: now.Add(-7 * 24 * time.Hour).UnixMilli()}},
	}
	got := idleSessions(list, now)
	if !reflect.DeepEqual(got, []string{"older"}) {
		t.Fatalf("idle = %v", got)
	}
}

func TestAgentActivityStates(t *testing.T) {
	for _, s := range []string{"", "none", "idle"} {
		if isAgentActivityState(s) {
			t.Fatalf("%q counted as activity", s)
		}
	}
	for _, s := range []string{"thinking", "editing", "action_required", "task_complete"} {
		if !isAgentActivityState(s) {
			t.Fatalf("%q not counted as activity", s)
		}
	}
}

func TestNoteAgentActivityStampsAtMostOncePerMinute(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s"}}
	})
	a.noteAgentActivity("s")
	first, _ := a.sessionMeta("s")
	if first.LastActiveAt == 0 {
		t.Fatal("not stamped")
	}
	a.noteAgentActivity("s")
	second, _ := a.sessionMeta("s")
	if second.LastActiveAt != first.LastActiveAt {
		t.Fatal("stamped again within a minute")
	}
}
