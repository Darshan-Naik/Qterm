package agy

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestMergeHooksKeepsOtherEntries(t *testing.T) {
	raw := []byte(`{"user-hooks":{"Stop":[{"type":"command","command":"say done"}]}}`)
	entry := hooksEntry("/x/hook.sh")
	out, changed := mergeHooks(raw, entry)
	if !changed {
		t.Fatal("expected a change")
	}
	var root map[string]any
	if err := json.Unmarshal(out, &root); err != nil {
		t.Fatal(err)
	}
	if _, ok := root["user-hooks"]; !ok {
		t.Fatal("user's own hooks were dropped")
	}
	if _, ok := root[hooksKey]; !ok {
		t.Fatal("qterm hooks missing")
	}
	if _, again := mergeHooks(out, entry); again {
		t.Fatal("second merge should be a no-op")
	}
}

func TestMergeHooksNeverOverwritesBadJSON(t *testing.T) {
	if _, changed := mergeHooks([]byte("{not json"), hooksEntry("/x/hook.sh")); changed {
		t.Fatal("unreadable hooks.json must be left alone")
	}
}

func TestDropHooks(t *testing.T) {
	merged, _ := mergeHooks([]byte(`{"other":{}}`), hooksEntry("/x/hook.sh"))
	out, changed := dropHooks(merged)
	if !changed || strings.Contains(string(out), hooksKey) || !strings.Contains(string(out), "other") {
		t.Fatalf("drop: %s", out)
	}
}

func TestHookCommandFallbacks(t *testing.T) {
	if c := hookCommand("/a b/hook.sh", "Stop"); !strings.HasPrefix(c, "/bin/sh -c '") || !strings.Contains(c, "decision") {
		t.Fatalf("stop command: %s", c)
	}
}

func writeFile(path, body string) error { return os.WriteFile(path, []byte(body), 0o644) }
