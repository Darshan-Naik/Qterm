package teams

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestMessageStoreRingBufferAndPersistence(t *testing.T) {
	dir := t.TempDir()
	store := NewMessageStore(dir)

	// Append more than MaxMessagesPerTeam to verify bounded ring buffer.
	total := MaxMessagesPerTeam + 25
	for i := 0; i < total; i++ {
		rec, err := store.Append(MessageRecord{
			TeamID:        "team-1",
			FromSessionID: "s-from",
			ToSessionID:   "s-to",
			FromName:      "Builder",
			ToName:        "Tester",
			Kind:          MessageKindMessage,
			Body:          fmt.Sprintf("msg-%d", i),
		})
		if err != nil {
			t.Fatalf("Append %d: %v", i, err)
		}
		if rec.ID == "" || rec.TS == 0 {
			t.Fatalf("expected generated ID and TS, got %+v", rec)
		}
	}

	got := store.List("team-1")
	if len(got) != MaxMessagesPerTeam {
		t.Fatalf("len = %d, want %d", len(got), MaxMessagesPerTeam)
	}
	if got[0].Body != "msg-25" || got[len(got)-1].Body != fmt.Sprintf("msg-%d", total-1) {
		t.Fatalf("unexpected ring bounds: first=%q last=%q", got[0].Body, got[len(got)-1].Body)
	}

	// Verify persisted file path and reload from a fresh store instance.
	expectedFile := filepath.Join(dir, "team-messages", "team-1.json")
	if _, err := os.Stat(expectedFile); err != nil {
		t.Fatalf("expected persisted file %s: %v", expectedFile, err)
	}
	reloaded := NewMessageStore(dir).List("team-1")
	if len(reloaded) != MaxMessagesPerTeam || reloaded[0].Body != "msg-25" {
		t.Fatalf("reloaded mismatch: len=%d first=%+v", len(reloaded), reloaded[0])
	}

	// Reject path traversal ids.
	if _, err := store.Append(MessageRecord{TeamID: "../evil", Kind: MessageKindUser, Body: "x"}); err == nil {
		t.Fatal("expected error for invalid team id")
	}

	// DeleteTeam removes disk file and cache.
	store.DeleteTeam("team-1")
	if len(store.List("team-1")) != 0 {
		t.Fatal("expected empty list after DeleteTeam")
	}
	if _, err := os.Stat(expectedFile); !os.IsNotExist(err) {
		t.Fatalf("expected file deleted, stat err=%v", err)
	}
}
