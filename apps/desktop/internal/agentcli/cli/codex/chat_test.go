package codex

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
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

// ── Fakes ───────────────────────────────────────────────────────────────────

type rpcCall struct {
	method string
	params map[string]any
}

type rpcReply struct {
	id     any
	result map[string]any
}

type fakeRPC struct {
	mu        sync.Mutex
	calls     []rpcCall
	results   map[string]map[string]any
	errs      map[string]error
	replies   chan rpcReply
	rejected  []string
	closed    bool
	notifies  []string
	requested chan string
}

func newFakeRPC() *fakeRPC {
	return &fakeRPC{
		results:   map[string]map[string]any{},
		errs:      map[string]error{},
		replies:   make(chan rpcReply, 16),
		requested: make(chan string, 32),
	}
}

func toMap(v any) map[string]any {
	b, _ := json.Marshal(v)
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	return m
}

func (f *fakeRPC) Request(method string, params any) (map[string]any, error) {
	f.mu.Lock()
	f.calls = append(f.calls, rpcCall{method: method, params: toMap(params)})
	res, err := f.results[method], f.errs[method]
	f.mu.Unlock()
	f.requested <- method
	if err != nil {
		return nil, err
	}
	if res == nil {
		res = map[string]any{}
	}
	return res, nil
}

func (f *fakeRPC) Notify(method string, _ any) {
	f.mu.Lock()
	f.notifies = append(f.notifies, method)
	f.mu.Unlock()
}

func (f *fakeRPC) Respond(id any, result any) {
	f.replies <- rpcReply{id: id, result: toMap(result)}
}

func (f *fakeRPC) Reject(id any, message string) {
	f.mu.Lock()
	f.rejected = append(f.rejected, message)
	f.mu.Unlock()
}

func (f *fakeRPC) Close() {
	f.mu.Lock()
	f.closed = true
	f.mu.Unlock()
}

func (f *fakeRPC) call(method string) (rpcCall, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i := len(f.calls) - 1; i >= 0; i-- {
		if f.calls[i].method == method {
			return f.calls[i], true
		}
	}
	return rpcCall{}, false
}

func (f *fakeRPC) waitRequest(t *testing.T, method string) rpcCall {
	t.Helper()
	deadline := time.After(2 * time.Second)
	for {
		if c, ok := f.call(method); ok {
			return c
		}
		select {
		case <-f.requested:
		case <-deadline:
			t.Fatalf("no %s request", method)
		}
	}
}

func (f *fakeRPC) waitReply(t *testing.T) rpcReply {
	t.Helper()
	select {
	case r := <-f.replies:
		return r
	case <-time.After(2 * time.Second):
		t.Fatal("no reply to the server")
		return rpcReply{}
	}
}

type fakeHost struct {
	mu        sync.Mutex
	order     []string
	items     map[string]chat.Item
	history   []chat.Item
	working   []bool
	meta      []core.ChatMeta
	resumeID  string
	used, max int
	approvals []chat.Approval
	closed    []string
	// answer decides an approval; nil waits for abort.
	answer func(chat.Approval) (chat.ApprovalResponse, bool)
}

func newFakeHost() *fakeHost { return &fakeHost{items: map[string]chat.Item{}} }

func (h *fakeHost) UpsertItem(item chat.Item) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.items[item.ID]; !ok {
		h.order = append(h.order, item.ID)
	}
	h.items[item.ID] = item
	h.history = append(h.history, item)
}
func (h *fakeHost) SetWorking(w bool) {
	h.mu.Lock()
	h.working = append(h.working, w)
	h.mu.Unlock()
}
func (h *fakeHost) SetMeta(m core.ChatMeta) {
	h.mu.Lock()
	h.meta = append(h.meta, m)
	h.mu.Unlock()
}
func (h *fakeHost) SetResumeID(id string)                    { h.mu.Lock(); h.resumeID = id; h.mu.Unlock() }
func (h *fakeHost) SetCommands([]core.ChatCommand)           {}
func (h *fakeHost) SetContext(used, max int)                 { h.mu.Lock(); h.used, h.max = used, max; h.mu.Unlock() }
func (h *fakeHost) SetSuggestion(string)                     {}
func (h *fakeHost) SetBackgroundTasks([]chat.BackgroundTask) {}
func (h *fakeHost) Closed(msg string)                        { h.mu.Lock(); h.closed = append(h.closed, msg); h.mu.Unlock() }

func (h *fakeHost) RequestApproval(req chat.Approval, abort <-chan struct{}) (chat.ApprovalResponse, error) {
	h.mu.Lock()
	h.approvals = append(h.approvals, req)
	answer := h.answer
	h.mu.Unlock()
	if answer != nil {
		if resp, ok := answer(req); ok {
			return resp, nil
		}
	}
	<-abort
	return chat.ApprovalResponse{}, errors.New("aborted")
}

func (h *fakeHost) item(id string) chat.Item {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.items[id]
}

func (h *fakeHost) lastWorking() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.working) == 0 {
		return false
	}
	return h.working[len(h.working)-1]
}

func (h *fakeHost) notices() []chat.Item {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []chat.Item{}
	for _, id := range h.order {
		if it := h.items[id]; it.Kind == "notice" {
			out = append(out, it)
		}
	}
	return out
}

// newTestConn is a connection past its handshake, on thread th-1.
func newTestConn(t *testing.T, opts core.ChatStartOptions) (*connection, *fakeRPC, *fakeHost) {
	t.Helper()
	rpc := newFakeRPC()
	rpc.results["thread/start"] = map[string]any{
		"thread": map[string]any{"id": "th-1"}, "model": "gpt-5.5", "reasoningEffort": "medium",
	}
	rpc.results["thread/resume"] = rpc.results["thread/start"]
	rpc.results["turn/start"] = map[string]any{"turn": map[string]any{"id": "turn-1"}}
	host := newFakeHost()
	c := newConnection(opts, host)
	c.setRPC(rpc)
	if err := c.open(); err != nil {
		t.Fatal(err)
	}
	return c, rpc, host
}

// play feeds a fixture's lines to the connection as the server would. With
// an rpc, each request from the server waits for its answer before the next
// line, as the real server waits on an approval; the answers come back.
func play(t *testing.T, c *connection, name string, rpc *fakeRPC) []rpcReply {
	t.Helper()
	f, err := os.Open(filepath.Join("testdata", "chat", name))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	replies := []rpcReply{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var msg map[string]any
		if err := json.Unmarshal([]byte(line), &msg); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		method := asString(msg["method"])
		if msg["id"] != nil {
			c.onRequest(msg["id"], method, asRecord(msg["params"]))
			if rpc != nil {
				replies = append(replies, rpc.waitReply(t))
			}
		} else {
			c.onNotification(method, asRecord(msg["params"]))
		}
	}
	return replies
}

// ── Tests ───────────────────────────────────────────────────────────────────

func TestOpenThreadParams(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{
		SessionID: "s1", Cwd: "/tmp/p", PermissionMode: chat.ModeAcceptEdits,
		Model: "gpt-5.5", Effort: "high", Instructions: "Be brief.",
		MCPServers: []map[string]any{{
			"name": "qterm", "command": "/app/qterm", "args": []any{"mcp"},
			"env": []any{map[string]any{"name": "QTERM_SESSION_ID", "value": "s1"}},
		}},
	})
	defer c.Close()
	call, _ := rpc.call("thread/start")
	p := call.params
	if p["cwd"] != "/tmp/p" || p["approvalPolicy"] != "on-request" || p["sandbox"] != "workspace-write" {
		t.Fatalf("policy params: %v", p)
	}
	if p["model"] != "gpt-5.5" || p["developerInstructions"] != "Be brief." {
		t.Fatalf("model/instructions: %v", p)
	}
	cfg := asRecord(p["config"])
	if cfg["model_reasoning_effort"] != "high" {
		t.Fatalf("effort: %v", cfg)
	}
	server := asRecord(asRecord(cfg["mcp_servers"])["qterm"])
	if server["command"] != "/app/qterm" || asRecord(server["env"])["QTERM_SESSION_ID"] != "s1" {
		t.Fatalf("mcp: %v", server)
	}
	if host.resumeID != "th-1" {
		t.Fatalf("resume id %q", host.resumeID)
	}
	if len(host.meta) == 0 || host.meta[0].Model != "gpt-5.5" || host.meta[0].PermissionMode != chat.ModeAcceptEdits {
		t.Fatalf("meta: %+v", host.meta)
	}
	rpc.mu.Lock()
	notified := strings.Join(rpc.notifies, ",")
	rpc.mu.Unlock()
	if notified != "initialized" {
		t.Fatalf("notifies: %s", notified)
	}
}

func TestResumeUsesThreadResume(t *testing.T) {
	c, rpc, _ := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p", ResumeID: "th-old"})
	defer c.Close()
	call, ok := rpc.call("thread/resume")
	if !ok || call.params["threadId"] != "th-old" {
		t.Fatalf("resume call: %+v", call)
	}
}

func TestPolicies(t *testing.T) {
	cases := map[string][2]string{
		chat.ModeAsk:         {"on-request", "read-only"},
		chat.ModeAcceptEdits: {"on-request", "workspace-write"},
		chat.ModeAuto:        {"on-request", "workspace-write"},
		chat.ModePlan:        {"never", "read-only"},
		chat.ModeFullAccess:  {"never", "danger-full-access"},
	}
	for mode, want := range cases {
		p := policyFor(mode)
		if p.approval != want[0] || p.sandbox != want[1] {
			t.Errorf("%s: %+v", mode, p)
		}
		// Always said: left out, some accounts have everything approved for them.
		if want := map[bool]string{true: "auto_review", false: "user"}[mode == chat.ModeAuto]; p.reviewer != want {
			t.Errorf("%s: reviewed by %q", mode, p.reviewer)
		}
	}
	if policyFor(chat.ModeFullAccess).sandboxPolicy["type"] != "dangerFullAccess" {
		t.Error("full access sandbox policy")
	}
}

func TestMessageAndReasoningStreaming(t *testing.T) {
	c, _, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	play(t, c, "stream.ndjson", nil)

	if _, ok := host.items["u-1"]; ok {
		t.Fatal("the user's own message is already on the timeline")
	}
	thinking := host.item("rs-1")
	if thinking.Kind != "thinking" || thinking.Text != "Looking at the files.\n\nThen answering." || thinking.Streaming {
		t.Fatalf("thinking: %+v", thinking)
	}
	// The streamed text matched before the item completed.
	sawStreamed := false
	for _, it := range host.history {
		if it.ID == "rs-1" && it.Streaming && it.Text == "Looking at the files.\n\nThen answering." {
			sawStreamed = true
		}
	}
	if !sawStreamed {
		t.Fatal("reasoning parts weren't streamed as paragraphs")
	}
	msg := host.item("msg-1")
	if msg.Kind != "assistant" || msg.Text != "Hello, world" || msg.Streaming {
		t.Fatalf("message: %+v", msg)
	}
	partial := false
	for _, it := range host.history {
		if it.ID == "msg-1" && it.Text == "Hello" && it.Streaming {
			partial = true
		}
	}
	if !partial {
		t.Fatal("message deltas weren't streamed")
	}
	if host.used != 4200 || host.max != 258400 {
		t.Fatalf("context %d/%d", host.used, host.max)
	}
	if host.lastWorking() {
		t.Fatal("still working after the turn completed")
	}
}

func TestCommandExecutionWithApproval(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	host.answer = func(chat.Approval) (chat.ApprovalResponse, bool) {
		return chat.ApprovalResponse{Decision: "allow-always"}, true
	}
	reply := play(t, c, "command.ndjson", rpc)[0]
	if fmt.Sprint(reply.id) != "7" || reply.result["decision"] != "acceptForSession" {
		t.Fatalf("reply: %+v", reply)
	}
	host.mu.Lock()
	approval := host.approvals[0]
	host.mu.Unlock()
	if approval.Title != "Run: ls -la" || !approval.CanAlwaysAllow || approval.Reason != "needs to list files" || approval.ToolName != "Bash" {
		t.Fatalf("approval: %+v", approval)
	}
	if asRecord(approval.Input)["cwd"] != "/tmp/p" {
		t.Fatalf("approval input: %+v", approval.Input)
	}
	streamed := false
	for _, it := range host.history {
		if it.ID == "cmd-1" && it.Status == "running" && it.Result == "total 0\na.txt\n" {
			streamed = true
		}
	}
	if !streamed {
		t.Fatal("command output didn't stream")
	}
	tool := host.item("cmd-1")
	if tool.Name != "Bash" || tool.Summary != "ls -la" || tool.Status != "done" || tool.Result != "total 0\na.txt\n" || tool.DurationMs != 12 {
		t.Fatalf("tool: %+v", tool)
	}
	if asRecord(tool.Input)["command"] != "ls -la" {
		t.Fatalf("input: %+v", tool.Input)
	}
}

func TestFileChangeDiffAndDecline(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	host.answer = func(chat.Approval) (chat.ApprovalResponse, bool) {
		return chat.ApprovalResponse{Decision: "deny"}, true
	}
	reply := play(t, c, "filechange.ndjson", rpc)[0]
	if reply.id != "req-9" || reply.result["decision"] != "decline" {
		t.Fatalf("reply: %+v", reply)
	}
	host.mu.Lock()
	approval := host.approvals[0]
	host.mu.Unlock()
	if approval.Title != "Edit: /tmp/p/a.txt, /tmp/p/b.txt" || approval.ToolName != "Edit" || !approval.CanAlwaysAllow {
		t.Fatalf("approval: %+v", approval)
	}
	diffs := asArray(asRecord(approval.Input)["diffs"])
	if len(diffs) != 2 || !strings.Contains(asString(asRecord(diffs[0])["diff"]), "+line 2") || asRecord(diffs[1])["kind"] != "add" {
		t.Fatalf("approval shows no diff: %+v", approval.Input)
	}
	tool := host.item("fc-1")
	wantDiff := "--- /tmp/p/a.txt\n+++ /tmp/p/a.txt\n@@ -1,2 +1,2 @@\n line one\n-line two\n+line 2\n" +
		"--- /dev/null\n+++ /tmp/p/b.txt\n@@ -0,0 +1,1 @@\n+hi"
	if tool.Diff != wantDiff {
		t.Fatalf("diff:\n%s\nwant:\n%s", tool.Diff, wantDiff)
	}
	if tool.Name != "Edit" || tool.Status != "error" || asRecord(tool.Input)["file_path"] != "/tmp/p/a.txt" {
		t.Fatalf("tool: %+v", tool)
	}
}

func TestFullAccessAutoApprovesRequests(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p", PermissionMode: chat.ModeFullAccess})
	defer c.Close()

	reply := play(t, c, "filechange.ndjson", rpc)[0]
	if reply.id != "req-9" || reply.result["decision"] != "acceptForSession" {
		t.Fatalf("fileChange reply: %+v", reply)
	}
	reply = play(t, c, "command.ndjson", rpc)[0]
	if fmt.Sprint(reply.id) != "7" || reply.result["decision"] != "acceptForSession" {
		t.Fatalf("command reply: %+v", reply)
	}
	host.mu.Lock()
	asked := len(host.approvals)
	host.mu.Unlock()
	if asked != 0 {
		t.Fatalf("expected 0 user approval prompts in full access, got %d", asked)
	}
}

func TestPlanUpdates(t *testing.T) {
	c, _, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	play(t, c, "plan.ndjson", nil)
	var first chat.Item
	for _, it := range host.history {
		if it.Kind == "plan" {
			first = it
			break
		}
	}
	if first.ID != "codex-plan:turn-4" || first.Status != "running" || first.Text != "Small fix" || len(first.Steps) != 3 {
		t.Fatalf("plan: %+v", first)
	}
	if first.Steps[1].Status != "in_progress" || first.Steps[0].Status != "completed" || first.Steps[2].Status != "pending" {
		t.Fatalf("steps: %+v", first.Steps)
	}
	final := host.item("codex-plan:turn-4")
	if final.Status != "done" {
		t.Fatalf("final plan: %+v", final)
	}
}

func TestErrorOffersSignIn(t *testing.T) {
	c, _, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	play(t, c, "autherror.ndjson", nil)
	notices := host.notices()
	if len(notices) != 1 {
		t.Fatalf("want one notice (retrying errors hidden, failure shown once), got %+v", notices)
	}
	n := notices[0]
	if n.Tone != "error" || len(n.Fixes) != 1 || n.Fixes[0].Kind != "sign-in" || n.Fixes[0].Command != "codex login" {
		t.Fatalf("notice: %+v", n)
	}
	if host.lastWorking() {
		t.Fatal("still working")
	}
}

func TestRateLimitNoticeOffersRetry(t *testing.T) {
	c, _, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	play(t, c, "ratelimit.ndjson", nil)
	notices := host.notices()
	if len(notices) != 1 {
		t.Fatalf("notices: %+v", notices)
	}
	n := notices[0]
	if !strings.HasPrefix(n.Text, "You've hit your usage limit.\nResets ") || len(n.Fixes) != 1 || n.Fixes[0].Kind != "retry" {
		t.Fatalf("notice: %+v", n)
	}
}

func TestStartFailureSignIn(t *testing.T) {
	msg, fixes := startFailure(errors.New("failed to load configuration: Your access token could not be refreshed because your refresh token was revoked. Please log out and sign in again."))
	if strings.HasPrefix(msg, "failed to load") || len(fixes) != 1 || fixes[0].Kind != "sign-in" {
		t.Fatalf("%q %+v", msg, fixes)
	}
	_, fixes = startFailure(errors.New("connection reset"))
	if len(fixes) != 1 || fixes[0].Kind != "retry" {
		t.Fatalf("%+v", fixes)
	}
}

func TestSendInterruptAndQueue(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p", PermissionMode: chat.ModePlan, Effort: "low"})
	defer c.Close()
	c.Send("first", []core.ChatImage{{MediaType: "image/png", Data: "AAAA"}, {MediaType: "application/pdf", Data: "BBBB"}}, false)
	start := rpc.waitRequest(t, "turn/start")
	input := asArray(start.params["input"])
	if len(input) != 2 || asRecord(input[1])["url"] != "data:image/png;base64,AAAA" {
		t.Fatalf("input: %+v", input)
	}
	if start.params["approvalPolicy"] != "never" || asRecord(start.params["sandboxPolicy"])["type"] != "readOnly" || start.params["effort"] != "low" {
		t.Fatalf("turn params: %+v", start.params)
	}
	if len(host.notices()) != 1 {
		t.Fatal("dropped PDF wasn't mentioned")
	}
	c.onNotification("turn/started", map[string]any{"turn": map[string]any{"id": "turn-1"}})

	// Mid-turn: a plain send waits, an interrupting one steers.
	c.Send("second", nil, false)
	c.Send("now", nil, true)
	steer := rpc.waitRequest(t, "turn/steer")
	if steer.params["expectedTurnId"] != "turn-1" || steer.params["threadId"] != "th-1" {
		t.Fatalf("steer: %+v", steer.params)
	}

	// A pending approval is cancelled by the interrupt.
	c.onRequest(float64(3), "item/commandExecution/requestApproval", map[string]any{"itemId": "cmd-9", "command": "rm -rf x"})
	time.Sleep(20 * time.Millisecond)
	if err := c.Interrupt(); err != nil {
		t.Fatal(err)
	}
	interrupt := rpc.waitRequest(t, "turn/interrupt")
	if interrupt.params["turnId"] != "turn-1" {
		t.Fatalf("interrupt: %+v", interrupt.params)
	}
	reply := rpc.waitReply(t)
	if reply.result["decision"] != "cancel" {
		t.Fatalf("approval not cancelled: %+v", reply)
	}
	// The interrupt dropped the queued send; the turn ending stops work.
	c.onNotification("turn/completed", map[string]any{"turn": map[string]any{"id": "turn-1", "status": "interrupted"}})
	rpc.mu.Lock()
	starts := 0
	for _, call := range rpc.calls {
		if call.method == "turn/start" {
			starts++
		}
	}
	rpc.mu.Unlock()
	if starts != 1 || host.lastWorking() {
		t.Fatalf("starts=%d working=%v", starts, host.lastWorking())
	}
}

func TestQueuedSendRunsAfterTurn(t *testing.T) {
	c, rpc, _ := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	c.Send("first", nil, false)
	rpc.waitRequest(t, "turn/start")
	c.onNotification("turn/started", map[string]any{"turn": map[string]any{"id": "turn-1"}})
	c.Send("second", nil, false)
	c.onNotification("turn/completed", map[string]any{"turn": map[string]any{"id": "turn-1", "status": "completed"}})
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		call, _ := rpc.call("turn/start")
		if text := asString(asRecord(asArray(call.params["input"])[0])["text"]); text == "second" {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("queued send never started")
}

func TestQuestionsAndElicitation(t *testing.T) {
	c, rpc, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	host.answer = func(a chat.Approval) (chat.ApprovalResponse, bool) {
		if a.Form != nil {
			return chat.ApprovalResponse{Decision: "submit", Values: map[string]any{"token": "abc"}}, true
		}
		return chat.ApprovalResponse{Decision: "answer", Answers: map[string]string{"Which DB?": "Postgres"}}, true
	}
	c.onRequest(float64(4), "item/tool/requestUserInput", map[string]any{
		"itemId": "q-1",
		"questions": []any{map[string]any{
			"id": "db", "header": "Database", "question": "Which DB?",
			"options": []any{map[string]any{"label": "Postgres", "description": "SQL"}, map[string]any{"label": "Mongo", "description": "Docs"}},
		}},
	})
	reply := rpc.waitReply(t)
	answers := asArray(asRecord(asRecord(reply.result["answers"])["db"])["answers"])
	if len(answers) != 1 || answers[0] != "Postgres" {
		t.Fatalf("answers: %+v", reply.result)
	}
	if got := host.item("question:q-1"); got.Answers["Which DB?"] != "Postgres" {
		t.Fatalf("question item: %+v", got)
	}

	c.onRequest(float64(5), "mcpServer/elicitation/request", map[string]any{
		"serverName": "github", "mode": "form", "message": "Need a token",
		"requestedSchema": map[string]any{
			"type": "object", "required": []any{"token"},
			"properties": map[string]any{
				"token": map[string]any{"type": "string", "title": "Token", "description": "Read only is enough."},
				"scope": map[string]any{"type": "string", "enum": []any{"repo", "org"}},
			},
		},
	})
	reply = rpc.waitReply(t)
	if reply.result["action"] != "accept" || asRecord(reply.result["content"])["token"] != "abc" {
		t.Fatalf("elicitation reply: %+v", reply.result)
	}
	host.mu.Lock()
	form := host.approvals[len(host.approvals)-1].Form
	host.mu.Unlock()
	if form == nil || len(form.Fields) != 2 || form.Fields[0].ID != "token" || !form.Fields[0].Required || len(form.Fields[1].Options) != 2 {
		t.Fatalf("form: %+v", form)
	}
	if token := form.Fields[0]; token.Type != "string" || token.Description != "Read only is enough." {
		t.Fatalf("token field: %+v", token)
	}
}

func TestListModels(t *testing.T) {
	c, rpc, _ := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	rpc.results["model/list"] = map[string]any{"data": []any{
		map[string]any{"id": "gpt-5.5", "displayName": "GPT-5.5", "description": "Smart", "hidden": false,
			"supportedReasoningEfforts": []any{map[string]any{"reasoningEffort": "low"}, map[string]any{"reasoningEffort": "high"}}},
		map[string]any{"id": "secret", "hidden": true},
	}}
	models, err := c.ListModels()
	if err != nil {
		t.Fatal(err)
	}
	if len(models) != 1 || models[0].Label != "GPT-5.5" || strings.Join(models[0].Efforts, ",") != "low,high" {
		t.Fatalf("models: %+v", models)
	}
}

func TestProcessExitCloses(t *testing.T) {
	c, _, host := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	c.onExit("panic: boom")
	if len(host.closed) != 1 || host.closed[0] != "panic: boom" {
		t.Fatalf("closed: %+v", host.closed)
	}
}

func TestThreadReadHistory(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("testdata", "chat", "thread_read.json"))
	if err != nil {
		t.Fatal(err)
	}
	var read map[string]any
	if err := json.Unmarshal(b, &read); err != nil {
		t.Fatal(err)
	}
	items := threadItems(asRecord(read["thread"]))
	kinds := []string{}
	for _, it := range items {
		kinds = append(kinds, it.Kind)
	}
	if strings.Join(kinds, ",") != "user,thinking,tool,tool,assistant,user,notice" {
		t.Fatalf("kinds: %v", kinds)
	}
	if items[0].Text != "fix it" || items[0].ImageCount != 1 {
		t.Fatalf("user: %+v", items[0])
	}
	if items[2].Status != "done" || items[2].Result != "ok\n" {
		t.Fatalf("unsettled command: %+v", items[2])
	}
	if !strings.Contains(items[3].Diff, "+++ /tmp/p/a.txt") {
		t.Fatalf("diff: %q", items[3].Diff)
	}
	if items[6].Fixes[0].Kind != "sign-in" {
		t.Fatalf("failed turn: %+v", items[6])
	}
}

func TestRolloutHistory(t *testing.T) {
	items := rolloutItems(filepath.Join("testdata", "chat", "rollout.jsonl"))
	kinds := []string{}
	for _, it := range items {
		kinds = append(kinds, it.Kind+":"+it.Name)
	}
	if strings.Join(kinds, ",") != "user:,thinking:,assistant:,tool:Bash,tool:Edit,assistant:" {
		t.Fatalf("kinds: %v", kinds)
	}
	if items[3].Summary != "cat a.txt" || items[3].Result != "a\n" {
		t.Fatalf("command: %+v", items[3])
	}
	if items[4].Diff != "--- /tmp/p/a.txt\n+++ /tmp/p/a.txt\n@@ -1 +1 @@\n-a\n+b" {
		t.Fatalf("diff: %q", items[4].Diff)
	}
}

func TestItemsWithPictures(t *testing.T) {
	chatimage.Init(t.TempDir())
	png := "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
	image := map[string]any{"type": "image", "mimeType": "image/png", "data": png}
	call, ok := toItem(map[string]any{
		"id": "m", "type": "mcpToolCall", "server": "s", "tool": "shot", "status": "completed",
		"result": map[string]any{"content": []any{image}},
	}, false)
	if !ok || len(call.Images) != 1 || filepath.Ext(call.Images[0]) != ".png" {
		t.Fatalf("a tool's picture: %+v", call)
	}
	made, ok := toItem(map[string]any{"id": "g", "type": "imageGeneration", "result": png}, false)
	if !ok || made.Kind != "assistant" || !strings.HasPrefix(made.Text, "![Generated image](</") {
		t.Fatalf("a picture it made: %+v", made)
	}
	seen, ok := toItem(map[string]any{"id": "v", "type": "imageView", "path": "/w/a.png"}, false)
	if !ok || seen.Name != "Read" || len(seen.Images) != 1 {
		t.Fatalf("a picture it looked at: %+v", seen)
	}
	sent, ok := toItem(map[string]any{"id": "u", "type": "userMessage", "content": []any{
		map[string]any{"type": "text", "text": "look"},
		map[string]any{"type": "image", "url": "data:image/png;base64," + png},
	}}, true)
	if !ok || sent.ImageCount != 1 || len(sent.Thumbnails) != 1 || sent.Images[0] == "" {
		t.Fatalf("a picture the user sent: %+v", sent)
	}
}

func TestReadContextFromTheLastRequest(t *testing.T) {
	c := &connection{model: "m", lastUsage: map[string]any{
		"modelContextWindow": float64(1000),
		"last":               map[string]any{"totalTokens": float64(400), "inputTokens": float64(300), "cachedInputTokens": float64(250), "outputTokens": float64(100)},
	}}
	got, err := c.ReadContext()
	if err != nil || got.Used != 400 || got.Max != 1000 || len(got.Rows) != 4 || got.Rows[1].Tokens != 50 || got.Rows[3].Tokens != 600 {
		t.Fatalf("%+v %v", got, err)
	}
	if none, _ := (&connection{}).ReadContext(); none != nil {
		t.Fatalf("nothing said yet: %+v", none)
	}
}

func TestAFasterTierIsTurnedOffOutright(t *testing.T) {
	c, rpc, _ := newTestConn(t, core.ChatStartOptions{Cwd: "/tmp/p"})
	defer c.Close()
	turn := func(n int, text string) map[string]any {
		t.Helper()
		c.Send(text, nil, false)
		var params map[string]any
		deadline := time.Now().Add(2 * time.Second)
		for params == nil && time.Now().Before(deadline) {
			if call, _ := rpc.call("turn/start"); asString(asRecord(append(asArray(call.params["input"]), nil)[0])["text"]) == text {
				params = call.params
			}
			time.Sleep(2 * time.Millisecond)
		}
		id := fmt.Sprintf("turn-%d", n)
		c.onNotification("turn/started", map[string]any{"turn": map[string]any{"id": id}})
		c.onNotification("turn/completed", map[string]any{"turn": map[string]any{"id": id, "status": "completed"}})
		return params
	}
	if p := turn(1, "one"); p["serviceTier"] != nil || p["approvalsReviewer"] != "user" {
		t.Fatalf("first: %+v", p)
	}
	_ = c.SetBoosts(chat.Boosts{Speed: "fast"})
	if p := turn(2, "two"); p["serviceTier"] != "fast" {
		t.Fatalf("fast: %+v", p)
	}
	_ = c.SetBoosts(chat.Boosts{})
	if p := turn(3, "three"); p["serviceTier"] != standardTier {
		t.Fatalf("a tier holds for the turns after it: %+v", p)
	}
	m, _ := toModel(map[string]any{"id": "m", "serviceTiers": []any{map[string]any{"id": "default"}, map[string]any{"id": "fast", "name": "Fast"}}})
	old, _ := toModel(map[string]any{"id": "m", "additionalSpeedTiers": []any{"fast"}})
	if len(m.Speeds) != 1 || len(old.Speeds) != 1 || m.Speeds[0] != old.Speeds[0] {
		t.Fatalf("speeds: %+v %+v", m.Speeds, old.Speeds)
	}
}
