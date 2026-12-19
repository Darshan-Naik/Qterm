package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDeleteSessionRemovesEverything(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	root := filepath.Join(home, ".claude")
	id := "abc-123"
	mk := func(p, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mk(filepath.Join(root, "projects", "-a", id+".jsonl"), "{}\n")
	mk(filepath.Join(root, "projects", "-b", id, "subagents", "x.jsonl"), "{}\n")
	mk(filepath.Join(root, "projects", "-b", "keep.jsonl"), "{}\n")
	mk(filepath.Join(root, "file-history", id, "f1"), "x")
	mk(filepath.Join(root, "session-env", id, "env"), "x")
	mk(filepath.Join(root, "todos", id+"-agent-"+id+".json"), "[]")
	mk(filepath.Join(root, "todos", "other-agent.json"), "[]")
	mk(filepath.Join(root, "history.jsonl"),
		`{"display":"one","sessionId":"`+id+`"}`+"\n"+
			`{"display":"mentions `+id+` in text","sessionId":"zzz"}`+"\n"+
			`{"display":"two","sessionId":"zzz"}`+"\n")

	if got := (adapter{}).TranscriptPath("", id); !strings.HasSuffix(got, filepath.Join("-a", id+".jsonl")) {
		t.Fatalf("transcript path = %q", got)
	}
	ok, err := (adapter{}).DeleteSession(id)
	if err != nil || !ok {
		t.Fatalf("delete = %v, %v", ok, err)
	}
	for _, gone := range []string{
		filepath.Join(root, "projects", "-a", id+".jsonl"),
		filepath.Join(root, "projects", "-b", id),
		filepath.Join(root, "file-history", id),
		filepath.Join(root, "session-env", id),
		filepath.Join(root, "todos", id+"-agent-"+id+".json"),
	} {
		if _, err := os.Stat(gone); !os.IsNotExist(err) {
			t.Fatalf("%s still there", gone)
		}
	}
	for _, kept := range []string{
		filepath.Join(root, "projects", "-b", "keep.jsonl"),
		filepath.Join(root, "todos", "other-agent.json"),
	} {
		if _, err := os.Stat(kept); err != nil {
			t.Fatalf("%s removed", kept)
		}
	}
	hist, _ := os.ReadFile(filepath.Join(root, "history.jsonl"))
	if strings.Contains(string(hist), `"display":"one"`) || !strings.Contains(string(hist), "mentions") {
		t.Fatalf("history = %q", hist)
	}
}

func TestDeleteSessionRejectsUnsafeID(t *testing.T) {
	if _, err := (adapter{}).DeleteSession("../x"); err == nil {
		t.Fatal("expected error")
	}
}
