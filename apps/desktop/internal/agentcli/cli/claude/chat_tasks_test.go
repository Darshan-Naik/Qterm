package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTaskProgressAndUsage(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "subagent.jsonl")
	h.line(jsonObj{"type": "system", "subtype": "task_progress", "task_id": "agent7",
		"tool_use_id": "toolu_task", "summary": "Reading config.json"})
	call := h.host.item(t, "toolu_task")
	if len(call.Progress) != 1 || call.Progress[0] != "Reading config.json" {
		t.Fatalf("progress line on the delegating call: %+v", call.Progress)
	}
	h.c.mu.Lock()
	u := h.c.usageByTask["agent7"]
	h.c.mu.Unlock()
	if u == nil || u.Tokens != 10 || u.ToolUses != 1 {
		t.Fatalf("usage: %+v", u)
	}
}

func TestReadTaskCommandTailAndSubagent(t *testing.T) {
	dir := t.TempDir()
	out := filepath.Join(dir, "x.output")
	if err := os.WriteFile(out, []byte(strings.Repeat("a", taskOutputTail+10)+"end"), 0o600); err != nil {
		t.Fatal(err)
	}
	rememberOutputFile("bash9", out)
	h := newHarness(t)
	log, err := h.c.ReadTask("bash9", "command")
	if err != nil || log.Kind != "command" || !log.Truncated || !strings.HasSuffix(log.Output, "end") {
		t.Fatalf("command tail: %+v %v", log.Kind, err)
	}

	t.Setenv("HOME", dir)
	cwd := filepath.Join(dir, "proj")
	proj := filepath.Join(dir, ".claude", "projects", encodeProjectPath(cwd))
	if err := os.MkdirAll(filepath.Join(proj, "sess-1", "subagents"), 0o700); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(proj, "sess-1.jsonl"), []byte(`{"type":"user","uuid":"u0","message":{"role":"user","content":"hi"}}`+"\n"), 0o600)
	sub := `{"type":"user","uuid":"s1","isSidechain":true,"message":{"role":"user","content":"find it"}}
{"type":"assistant","uuid":"s2","isSidechain":true,"message":{"model":"claude-x-20250101","content":[{"type":"text","text":"Found it."}]}}
`
	_ = os.WriteFile(filepath.Join(proj, "sess-1", "subagents", "agent-a1.jsonl"), []byte(sub), 0o600)
	h.c.opts.Cwd = cwd
	h.c.sessionID = "sess-1"
	log, _ = h.c.ReadTask("a1", "agent")
	if log.Kind != "agent" || len(log.Items) != 2 || log.Model != "claude-x-20250101" {
		t.Fatalf("sub-agent log: %+v", log)
	}
	if log, _ := h.c.ReadTask("../x", "agent"); log.Kind != "unavailable" {
		t.Fatal("ids are checked")
	}
}
