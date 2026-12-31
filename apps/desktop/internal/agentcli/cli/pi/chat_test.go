package pi

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

type fakeHost struct {
	mu      sync.Mutex
	order   []string
	items   map[string]chat.Item
	working bool
	meta    core.ChatMeta
	resume  string
	used    int
	closed  string
	answer  core.ChatApprovalResponse
}

func (h *fakeHost) UpsertItem(it chat.Item) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.items == nil {
		h.items = map[string]chat.Item{}
	}
	if _, ok := h.items[it.ID]; !ok {
		h.order = append(h.order, it.ID)
	}
	h.items[it.ID] = it
}
func (h *fakeHost) SetWorking(w bool) { h.mu.Lock(); h.working = w; h.mu.Unlock() }
func (h *fakeHost) SetMeta(m core.ChatMeta) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if m.Model != "" {
		h.meta.Model = m.Model
	}
	if m.EffortInUse != "" {
		h.meta.EffortInUse = m.EffortInUse
	}
}
func (h *fakeHost) SetResumeID(id string)                    { h.mu.Lock(); h.resume = id; h.mu.Unlock() }
func (h *fakeHost) SetCommands([]core.ChatCommand)           {}
func (h *fakeHost) SetContext(used, _ int)                   { h.mu.Lock(); h.used = used; h.mu.Unlock() }
func (h *fakeHost) SetSuggestion(string)                     {}
func (h *fakeHost) SetBackgroundTasks([]chat.BackgroundTask) {}
func (h *fakeHost) Closed(msg string)                        { h.mu.Lock(); h.closed = msg; h.mu.Unlock() }
func (h *fakeHost) RequestApproval(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
	return h.answer, nil
}

func (h *fakeHost) list() []chat.Item {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]chat.Item, 0, len(h.order))
	for _, id := range h.order {
		out = append(out, h.items[id])
	}
	return out
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("timed out waiting for %s", what)
}

// A stand-in for the CLI: answers each request, and plays one turn when prompted.
const fakePi = `#!/bin/sh
printf '%s\n' "$*" > "$PI_ARGS"
while IFS= read -r line; do
  printf '%s\n' "$line" >> "$PI_LOG"
  id=$(printf '%s' "$line" | sed -n 's/.*"id":"\(req-[0-9]*\)".*/\1/p')
  case "$line" in
    *'"type":"get_state"'*) printf '{"type":"response","id":"%s","success":true,"data":{"sessionFile":"/s/1.jsonl","thinkingLevel":"low","model":{"id":"m1","contextWindow":1000}}}\n' "$id";;
    *'"type":"get_available_models"'*) printf '{"type":"response","id":"%s","success":true,"data":{"models":[{"id":"m1","provider":"a","name":"One"},{"id":"m2","provider":"b","reasoning":true}]}}\n' "$id";;
    *'"type":"set_thinking_level"'*) printf '{"type":"response","id":"%s","success":false,"error":"nope"}\n' "$id";;
    *'"type":"prompt"'*)
      printf '{"type":"response","id":"%s","success":true}\n' "$id"
      cat <<'TURN'
{"type":"agent_start"}
{"type":"message_update","assistantMessageEvent":{"type":"thinking_delta","delta":"hm"}}
{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"Hel"}}
{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"lo"}}
{"type":"message_end","message":{"role":"assistant","usage":{"totalTokens":120}}}
{"type":"tool_execution_start","toolCallId":"t1","toolName":"edit","args":{"path":"a.go","edits":[{"oldText":"x","newText":"y"}]}}
{"type":"tool_execution_end","toolCallId":"t1","toolName":"edit","isError":true,"result":{"content":[{"type":"text","text":"no match"}]}}
{"type":"extension_ui_request","id":"u1","method":"select","title":"Which?","options":["a","b"]}
{"type":"agent_end"}
TURN
      ;;
    *'"id":"req-'*) printf '{"type":"response","id":"%s","success":true,"data":{}}\n' "$id";;
  esac
done
`

func start(t *testing.T, host *fakeHost, opts core.ChatStartOptions) (core.ChatConnection, string, string) {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "pi"), []byte(fakePi), 0o755); err != nil {
		t.Fatal(err)
	}
	args, log := filepath.Join(dir, "args"), filepath.Join(dir, "log")
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	t.Setenv("PI_ARGS", args)
	t.Setenv("PI_LOG", log)
	opts.Cwd = dir
	conn, err := NewChat().StartChat(opts, host)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(conn.Close)
	return conn, args, log
}

func TestTurn(t *testing.T) {
	host := &fakeHost{answer: core.ChatApprovalResponse{Decision: "answer", Answers: map[string]string{"Which?": "b"}}}
	conn, args, log := start(t, host, core.ChatStartOptions{Model: "b/m2", ReadOnly: true, Instructions: "be brief"})
	if host.resume != "/s/1.jsonl" || host.meta.Model != "m2" || host.meta.EffortInUse != "low" {
		t.Fatalf("%+v", host.meta)
	}
	if b, _ := os.ReadFile(args); !strings.Contains(string(b), "--append-system-prompt be brief --tools "+readOnlyTools) {
		t.Fatalf("args %s", b)
	}
	conn.Send("hi", []core.ChatImage{{MediaType: chat.MediaTypePDF}}, false)
	waitFor(t, "the answered question", func() bool {
		b, _ := os.ReadFile(log)
		return strings.Contains(string(b), `"value":"b"`) || strings.Contains(string(b), `"cancelled":true`)
	})
	waitFor(t, "the turn's end", func() bool { host.mu.Lock(); defer host.mu.Unlock(); return !host.working && host.used == 120 })
	space, err := conn.(core.ChatContextReader).ReadContext()
	if err != nil || space == nil || space.Used != 120 || space.Max != 1000 || len(space.Rows) != 2 {
		t.Fatalf("what fills the conversation: %+v %v", space, err)
	}
	if ch := core.MidTurnChanges(conn); ch == nil || !ch.Model || !ch.Effort || !ch.PermissionMode {
		t.Fatalf("all of it can change mid-turn: %+v", ch)
	}
	items := host.list()
	if len(items) != 4 {
		t.Fatalf("%+v", items)
	}
	if items[0].Kind != "notice" || items[1].Kind != "thinking" || items[2].Text != "Hello" {
		t.Fatalf("%+v", items)
	}
	edit := items[3]
	if edit.Name != "Edit" || edit.Summary != "a.go" || edit.Status != "error" || edit.Result != "no match" {
		t.Fatalf("%+v", edit)
	}
	first := rec(arr(rec(edit.Input)["edits"])[0])
	if first["old_string"] != "x" || first["new_string"] != "y" {
		t.Fatalf("%+v", edit.Input)
	}
}

func TestModelsAndRefusals(t *testing.T) {
	host := &fakeHost{}
	conn, _, _ := start(t, host, core.ChatStartOptions{})
	list, err := conn.ListModels()
	if err != nil || len(list) != 2 || list[0].Label != "One" || len(list[0].Efforts) != 0 || len(list[1].Efforts) == 0 {
		t.Fatalf("%+v %v", list, err)
	}
	if err := conn.SetEffort("high"); err == nil || err.Error() != "nope" {
		t.Fatalf("err = %v", err)
	}
	if conn.SetModel("gone") == nil {
		t.Fatal("unknown model accepted")
	}
}

func TestExitFailsWhatIsWaiting(t *testing.T) {
	host := &fakeHost{}
	conn, _, _ := start(t, host, core.ChatStartOptions{})
	conn.Close()
	waitFor(t, "requests to fail", func() bool { _, err := conn.ListModels(); return err != nil })
	if host.closed != "" {
		t.Fatalf("closed with %q", host.closed)
	}
}

func TestHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s.jsonl")
	body := `{"type":"session"}
{"type":"message","message":{"role":"user","content":"hi"}}
{"type":"message","message":{"role":"assistant","content":[{"type":"thinking","thinking":"hm"},{"type":"text","text":"yo"},{"type":"toolCall","id":"t1","name":"bash","arguments":{"command":"ls"}}]}}
{"type":"message","message":{"role":"toolResult","toolCallId":"t1","isError":true,"content":[{"type":"text","text":"boom"}]}}
`
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	items, err := NewChat().LoadChatHistory("", path)
	if err != nil || len(items) != 4 {
		t.Fatalf("%+v %v", items, err)
	}
	if last := items[3]; last.Name != "Bash" || last.Summary != "ls" || last.Status != "error" || last.Result != "boom" {
		t.Fatalf("%+v", last)
	}
	if items, err := NewChat().LoadChatHistory("", path+".gone"); err != nil || items != nil {
		t.Fatalf("%v %v", items, err)
	}
}

func TestCompactionDeduplicatesRepeatedStarts(t *testing.T) {
	host := &fakeHost{}
	c := &connection{host: host}
	c.onEvent(map[string]any{"type": "auto_compaction_start"})
	c.onEvent(map[string]any{"type": "auto_compaction_start"})
	c.onEvent(map[string]any{"type": "auto_compaction_end"})
	items := host.list()
	if len(items) != 1 || !strings.Contains(items[0].Text, "summarized") || !items[0].Summarised || items[0].Streaming {
		t.Fatalf("items = %+v", items)
	}
}

func TestCompactionReportsStreamingAndHostState(t *testing.T) {
	var states []bool
	h := &piCompactingHost{fakeHost: &fakeHost{}, onCompact: func(on bool) { states = append(states, on) }}
	c := &connection{host: h}
	c.onEvent(map[string]any{"type": "auto_compaction_start"})
	during := h.list()
	if len(during) != 1 || !during[0].Streaming || during[0].Summarised {
		t.Fatalf("during compaction = %+v", during)
	}
	c.onEvent(map[string]any{"type": "auto_compaction_end"})
	after := h.list()
	if len(after) != 1 || after[0].Streaming || !after[0].Summarised {
		t.Fatalf("after compaction = %+v", after)
	}
	if len(states) != 2 || !states[0] || states[1] {
		t.Fatalf("compacting states = %v, want [true false]", states)
	}
}

type piCompactingHost struct {
	*fakeHost
	onCompact func(bool)
}

func (h *piCompactingHost) SetCompacting(on bool) { h.onCompact(on) }

func TestToolImagesExtracted(t *testing.T) {
	chatimage.Init(t.TempDir())
	host := &fakeHost{}
	c := newConnection(host)
	c.onEvent(map[string]any{"type": "tool_execution_start", "toolCallId": "t1", "toolName": "read", "args": map[string]any{"path": "shot.png"}})
	c.onEvent(map[string]any{
		"type":       "tool_execution_end",
		"toolCallId": "t1",
		"toolName":   "read",
		"result": map[string]any{
			"content": []any{
				map[string]any{"type": "text", "text": "ok"},
				map[string]any{"type": "image", "mimeType": "image/png", "data": "iVBORw0KGgo="},
			},
		},
	})
	items := host.list()
	if len(items) != 1 || len(items[0].Images) != 1 {
		t.Fatalf("expected 1 tool image, got %+v", items)
	}
}
