package codex

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDeleteSessionByHandWhenCLIRefuses(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	prev := runCodexDelete
	runCodexDelete = func(string, string) error { return errors.New("no cli") }
	t.Cleanup(func() { runCodexDelete = prev })

	id := "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
	other := "0199a1b2-c3d4-7e5f-8a9b-ffffffffffff"
	dir := filepath.Join(home, ".codex", "sessions", "2026", "01", "02")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	rollout := filepath.Join(dir, "rollout-2026-01-02T10-00-00-"+id+".jsonl")
	keep := filepath.Join(dir, "rollout-2026-01-02T11-00-00-"+other+".jsonl")
	for _, p := range []string{rollout, keep} {
		if err := os.WriteFile(p, []byte("{}\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	index := filepath.Join(home, ".codex", "session_index.jsonl")
	body := `{"id":"` + id + `","thread_name":"a"}` + "\n" + `{"id":"` + other + `","thread_name":"b"}` + "\n"
	if err := os.WriteFile(index, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}

	if got := (adapter{}).TranscriptPath("", id); got != rollout {
		t.Fatalf("transcript path = %q", got)
	}
	ok, err := (adapter{}).DeleteSession(id)
	if err != nil || !ok {
		t.Fatalf("delete = %v, %v", ok, err)
	}
	if _, err := os.Stat(rollout); !os.IsNotExist(err) {
		t.Fatal("rollout still there")
	}
	if _, err := os.Stat(keep); err != nil {
		t.Fatal("other rollout removed")
	}
	left, _ := os.ReadFile(index)
	if strings.Contains(string(left), id) || !strings.Contains(string(left), other) {
		t.Fatalf("index = %q", left)
	}
}

func TestDeleteSessionRejectsBadID(t *testing.T) {
	if _, err := (adapter{}).DeleteSession("../etc"); err == nil {
		t.Fatal("expected error")
	}
}
