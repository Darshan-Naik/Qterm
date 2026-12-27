package main

import (
	"slices"
	"testing"
	"time"

	"qterm/internal/config"
)

func TestTaggableSessions(t *testing.T) {
	early := time.UnixMilli(1000)
	got := taggableSessions([]config.SessionMeta{
		{ID: "quiet", Kind: "agent", CreatedAt: early},
		{ID: "shell", CreatedAt: early, LastActiveAt: 9000},
		{ID: "put away", Kind: "agent", CreatedAt: early, LastActiveAt: 9000, Archived: true},
		{ID: "an extension's", Kind: "agent", CreatedAt: early, LastActiveAt: 9000, Background: true},
		{ID: "busy", AgentCLI: "claude", CreatedAt: early, LastActiveAt: 5000},
		{ID: "just made", Kind: "agent", CreatedAt: time.UnixMilli(7000)},
	})
	ids := make([]string, len(got))
	for i, s := range got {
		ids[i] = s.ID
	}
	if want := []string{"just made", "busy", "quiet"}; !slices.Equal(ids, want) {
		t.Fatalf("got %v, want %v", ids, want)
	}
}
