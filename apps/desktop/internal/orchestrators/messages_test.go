package orchestrators

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMessageStoreKeepsFullLogOnDisk(t *testing.T) {
	dir := t.TempDir()
	store := NewMessageStore(dir)

	total := 250
	for i := 0; i < total; i++ {
		rec, err := store.Append(MessageRecord{
			OrchestratorID: "orchestrator-1", FromSessionID: "s-from", ToSessionID: "s-to",
			Kind: MessageKindHandoff, Body: fmt.Sprintf("msg-%d", i),
			Artifacts: []string{"a.go"},
		})
		if err != nil {
			t.Fatalf("Append %d: %v", i, err)
		}
		if rec.ID == "" || rec.TS == 0 {
			t.Fatalf("expected generated ID and TS, got %+v", rec)
		}
	}
	got := store.List("orchestrator-1")
	if len(got) != total || got[0].Body != "msg-0" || got[total-1].Artifacts[0] != "a.go" {
		t.Fatalf("len=%d first=%q", len(got), got[0].Body)
	}
	file := filepath.Join(dir, "orchestrator-messages", "orchestrator-1.jsonl")
	if _, err := os.Stat(file); err != nil {
		t.Fatalf("expected log file: %v", err)
	}
	if reloaded := NewMessageStore(dir).List("orchestrator-1"); len(reloaded) != total {
		t.Fatalf("reloaded len=%d", len(reloaded))
	}
	if _, err := store.Append(MessageRecord{OrchestratorID: "../evil", Kind: MessageKindUser, Body: "x"}); err == nil {
		t.Fatal("expected error for invalid orchestrator id")
	}
	// Forgetting an orchestrator keeps its log.
	store.Forget("orchestrator-1")
	if len(store.List("orchestrator-1")) != total {
		t.Fatal("log should survive Forget")
	}
}

func TestMessageStoreReadsLegacyArrayAndSkipsBadLines(t *testing.T) {
	dir := t.TempDir()
	msgDir := filepath.Join(dir, "orchestrator-messages")
	_ = os.MkdirAll(msgDir, 0o755)
	legacy, _ := json.Marshal([]MessageRecord{{ID: "old", OrchestratorID: "t", Kind: MessageKindMessage, Body: "hi", TS: 1}})
	_ = os.WriteFile(filepath.Join(msgDir, "t.json"), legacy, 0o644)
	_ = os.WriteFile(filepath.Join(msgDir, "t.jsonl"), []byte(`{"id":"n1","orchestratorId":"t","kind":"note","body":"a","ts":2}`+"\n{broken\n"), 0o644)
	got := NewMessageStore(dir).List("t")
	if len(got) != 2 || got[0].ID != "old" || got[1].ID != "n1" {
		t.Fatalf("got %+v", got)
	}
}

func TestMessageStoreKeepsLogsFromBeforeTheRename(t *testing.T) {
	dir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(dir, "team-messages"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "team-messages", "t.jsonl"), []byte(`{"id":"n1","teamId":"t","kind":"note","body":"a","ts":1}`+"\n"), 0o644)
	if _, err := NewMessageStore(dir).Append(MessageRecord{OrchestratorID: "t", Body: "b"}); err != nil {
		t.Fatal(err)
	}
	got := NewMessageStore(dir).List("t")
	if len(got) != 2 || got[0].Body != "a" || got[0].OrchestratorID != "t" || got[1].Body != "b" {
		t.Fatalf("got %+v", got)
	}
}

func TestMessageStoreClampsBody(t *testing.T) {
	store := NewMessageStore(t.TempDir())
	rec, _ := store.Append(MessageRecord{OrchestratorID: "t", Body: strings.Repeat("x", maxBody+10)})
	if !strings.HasSuffix(rec.Body, "[truncated]") || rec.Kind != MessageKindNote {
		t.Fatalf("not clamped: kind=%q len=%d", rec.Kind, len(rec.Body))
	}
}
