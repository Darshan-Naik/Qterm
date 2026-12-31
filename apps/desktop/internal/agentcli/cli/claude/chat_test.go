package claude

import (
	"bufio"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// fakeHost records what a connection tells the app.
type fakeHost struct {
	mu         sync.Mutex
	upserts    []chat.Item
	items      map[string]chat.Item
	order      []string
	working    []bool
	meta       []core.ChatMeta
	resumeIDs  []string
	commands   []core.ChatCommand
	ctxUsed    int
	ctxMax     int
	suggestion string
	tasks      []chat.BackgroundTask
	approvals  []core.ChatApproval
	closed     *string
	approve    func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error)
}

func newFakeHost() *fakeHost { return &fakeHost{items: map[string]chat.Item{}} }

func (h *fakeHost) UpsertItem(it chat.Item) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.upserts = append(h.upserts, it)
	if _, ok := h.items[it.ID]; !ok {
		h.order = append(h.order, it.ID)
	}
	h.items[it.ID] = it
}
func (h *fakeHost) SetWorking(w bool) { h.mu.Lock(); h.working = append(h.working, w); h.mu.Unlock() }
func (h *fakeHost) SetMeta(m core.ChatMeta) {
	h.mu.Lock()
	h.meta = append(h.meta, m)
	h.mu.Unlock()
}
func (h *fakeHost) SetResumeID(id string) {
	h.mu.Lock()
	h.resumeIDs = append(h.resumeIDs, id)
	h.mu.Unlock()
}
func (h *fakeHost) SetCommands(c []core.ChatCommand) { h.mu.Lock(); h.commands = c; h.mu.Unlock() }
func (h *fakeHost) SetContext(used, max int) {
	h.mu.Lock()
	h.ctxUsed, h.ctxMax = used, max
	h.mu.Unlock()
}
func (h *fakeHost) SetSuggestion(t string) { h.mu.Lock(); h.suggestion = t; h.mu.Unlock() }
func (h *fakeHost) SetBackgroundTasks(t []chat.BackgroundTask) {
	h.mu.Lock()
	h.tasks = t
	h.mu.Unlock()
}
func (h *fakeHost) RequestApproval(req core.ChatApproval, abort <-chan struct{}) (core.ChatApprovalResponse, error) {
	h.mu.Lock()
	h.approvals = append(h.approvals, req)
	approve := h.approve
	h.mu.Unlock()
	if approve == nil {
		<-abort
		return core.ChatApprovalResponse{}, errors.New("cancelled")
	}
	return approve(req, abort)
}
func (h *fakeHost) Closed(msg string) { h.mu.Lock(); h.closed = &msg; h.mu.Unlock() }

func (h *fakeHost) item(t *testing.T, id string) chat.Item {
	t.Helper()
	h.mu.Lock()
	defer h.mu.Unlock()
	it, ok := h.items[id]
	if !ok {
		t.Fatalf("no item %q; have %v", id, h.order)
	}
	return it
}

func (h *fakeHost) ofKind(kind string) []chat.Item {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []chat.Item{}
	for _, id := range h.order {
		if h.items[id].Kind == kind {
			out = append(out, h.items[id])
		}
	}
	return out
}

// harness is a connection with no process: lines are fed in by hand and
// what it writes is captured, with control requests answered from replies.
type harness struct {
	c       *connection
	host    *fakeHost
	mu      sync.Mutex
	written []jsonObj
	replies map[string]jsonObj
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	h := &harness{host: newFakeHost(), replies: map[string]jsonObj{}}
	h.c = newConnection(core.ChatStartOptions{SessionID: "app-1", Cwd: "/tmp/p"}, h.host)
	h.c.live.Store(true)
	h.c.write = func(b []byte) error {
		var msg jsonObj
		if err := json.Unmarshal(b, &msg); err != nil {
			t.Errorf("wrote bad JSON: %s", b)
			return nil
		}
		h.mu.Lock()
		h.written = append(h.written, msg)
		h.mu.Unlock()
		if str(msg["type"]) == "control_request" {
			req := rec(msg["request"])
			h.mu.Lock()
			reply, ok := h.replies[str(req["subtype"])]
			h.mu.Unlock()
			if !ok {
				reply = jsonObj{}
			}
			line, _ := json.Marshal(jsonObj{
				"type": "control_response",
				"response": jsonObj{
					"subtype": "success", "request_id": msg["request_id"], "response": reply,
				},
			})
			go h.c.handleLine(line)
		}
		return nil
	}
	return h
}

func (h *harness) feed(t *testing.T, name string) {
	t.Helper()
	f, err := os.Open(filepath.Join("testdata", "chat", name))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		if len(strings.TrimSpace(sc.Text())) > 0 {
			h.c.handleLine(append([]byte(nil), sc.Bytes()...))
		}
	}
}

func (h *harness) line(v jsonObj) {
	b, _ := json.Marshal(v)
	h.c.handleLine(b)
}

// waitWritten waits for a written message that matches.
func (h *harness) waitWritten(t *testing.T, match func(jsonObj) bool) jsonObj {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		h.mu.Lock()
		for _, m := range h.written {
			if match(m) {
				h.mu.Unlock()
				return m
			}
		}
		h.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("nothing matching was written; wrote %v", h.written)
	return nil
}

func controlReply(id string) func(jsonObj) bool {
	return func(m jsonObj) bool {
		return str(m["type"]) == "control_response" && str(rec(m["response"])["request_id"]) == id
	}
}

func controlRequest(subtype string) func(jsonObj) bool {
	return func(m jsonObj) bool {
		return str(m["type"]) == "control_request" && str(rec(m["request"])["subtype"]) == subtype
	}
}

func TestStreamingTextAndThinking(t *testing.T) {
	h := newHarness(t)
	h.replies["get_context_usage"] = jsonObj{"totalTokens": 47014, "maxTokens": 400000, "model": "claude-sonnet-5-5"}
	h.feed(t, "stream.jsonl")

	thinking := h.host.item(t, "msg_1:0")
	if thinking.Kind != "thinking" || thinking.Text != "Weighing the reply." || thinking.Streaming {
		t.Fatalf("thinking = %+v", thinking)
	}
	text := h.host.item(t, "msg_1:1")
	if text.Kind != "assistant" || text.Text != "Hello there" || text.Streaming {
		t.Fatalf("text = %+v", text)
	}
	// The partial whole messages don't repeat what already streamed.
	if got := len(h.host.ofKind("assistant")); got != 1 {
		t.Fatalf("assistant items = %d, want 1", got)
	}
	// The first piece goes out at once, still streaming.
	var first *chat.Item
	for i := range h.host.upserts {
		if h.host.upserts[i].ID == "msg_1:1" {
			first = &h.host.upserts[i]
			break
		}
	}
	if first == nil || first.Text != "Hel" || !first.Streaming {
		t.Fatalf("first upsert = %+v", first)
	}
	if len(h.host.resumeIDs) != 1 || h.host.resumeIDs[0] != "sess-1" {
		t.Fatalf("resume ids = %v", h.host.resumeIDs)
	}
	if len(h.host.working) < 2 || !h.host.working[0] || h.host.working[len(h.host.working)-1] {
		t.Fatalf("working = %v", h.host.working)
	}
	if h.host.suggestion != "Tell me more" {
		t.Fatalf("suggestion = %q", h.host.suggestion)
	}
	if h.host.meta[0].PermissionMode != chat.ModeAsk || h.host.meta[0].Model != "claude-sonnet-5-5" {
		t.Fatalf("init meta = %+v", h.host.meta[0])
	}
	// The turn's end asks how full the conversation is.
	h.waitWritten(t, controlRequest("get_context_usage"))
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		h.host.mu.Lock()
		used, max := h.host.ctxUsed, h.host.ctxMax
		h.host.mu.Unlock()
		if max > 0 {
			if used != 47014 || max != 400000 {
				t.Fatalf("context = %d/%d", used, max)
			}
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("context never set")
}

func TestDeltasAreBatched(t *testing.T) {
	h := newHarness(t)
	h.line(jsonObj{"type": "stream_event", "event": jsonObj{"type": "message_start", "message": jsonObj{"id": "m"}}})
	h.line(jsonObj{"type": "stream_event", "event": jsonObj{"type": "content_block_start", "index": 0, "content_block": jsonObj{"type": "text"}}})
	for i := 0; i < 200; i++ {
		h.line(jsonObj{"type": "stream_event", "event": jsonObj{"type": "content_block_delta", "index": 0, "delta": jsonObj{"type": "text_delta", "text": "x"}}})
	}
	h.line(jsonObj{"type": "stream_event", "event": jsonObj{"type": "content_block_stop", "index": 0}})
	n := 0
	for _, u := range h.host.upserts {
		if u.ID == "m:0" {
			n++
		}
	}
	if n > 5 {
		t.Fatalf("200 deltas made %d upserts", n)
	}
	if it := h.host.item(t, "m:0"); it.Text != strings.Repeat("x", 200) || it.Streaming {
		t.Fatalf("final = %d chars, streaming %v", len(it.Text), it.Streaming)
	}
}

func TestToolCallsAndDiffs(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "edit.jsonl")

	edit := h.host.item(t, "toolu_edit")
	if edit.Kind != "tool" || edit.Name != "Edit" || edit.Status != "done" || edit.Summary != "/tmp/p/notes.txt" {
		t.Fatalf("edit = %+v", edit)
	}
	if rec(edit.Input)["new_string"] != "new line" {
		t.Fatalf("edit input = %v", edit.Input)
	}
	if edit.Diff != "@@ -1,1 +1,1 @@\n-old line\n+new line" {
		t.Fatalf("edit diff = %q", edit.Diff)
	}
	write := h.host.item(t, "toolu_write")
	if write.Diff != "@@ -0,0 +1,2 @@\n+one\n+two" {
		t.Fatalf("write diff = %q", write.Diff)
	}
	bash := h.host.item(t, "toolu_bash")
	if bash.Status != "error" || bash.Result != "Exit code 1" || bash.Summary != "false" {
		t.Fatalf("bash = %+v", bash)
	}
}

func TestSubAgent(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "subagent.jsonl")

	task := h.host.item(t, "toolu_task")
	if task.AgentID != "agent7" || task.Status != "done" || task.Result != "The config is at config.json." {
		t.Fatalf("task = %+v", task)
	}
	read := h.host.item(t, "toolu_sub_read")
	if read.AgentID != "agent7" || read.Status != "done" {
		t.Fatalf("sub-agent read = %+v", read)
	}
	// A sub-agent's own text stays off the conversation.
	for _, it := range h.host.ofKind("assistant") {
		t.Fatalf("unexpected assistant item %+v", it)
	}
	reports := h.host.ofKind("report")
	if len(reports) != 1 || reports[0].Text != "Line one\nLine two" {
		t.Fatalf("reports = %+v", reports)
	}
}

func TestBackgroundTasks(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "tasks.jsonl")

	if len(h.host.tasks) != 1 || h.host.tasks[0].ID != "agent9" || h.host.tasks[0].Kind != "agent" {
		t.Fatalf("tasks = %+v", h.host.tasks)
	}
	ended := h.host.ofKind("task")
	if len(ended) != 1 {
		t.Fatalf("task items = %+v", ended)
	}
	if e := ended[0]; e.TaskID != "bash1" || e.TaskKind != "command" || e.Text != "npm run dev" || e.Status != "completed" {
		t.Fatalf("task item = %+v", e)
	}
	if len(h.host.commands) != 1 || h.host.commands[0].ArgumentHint != "[pr]" {
		t.Fatalf("commands = %+v", h.host.commands)
	}
}

func TestPermissionApproval(t *testing.T) {
	h := newHarness(t)
	h.host.approve = func(req core.ChatApproval, _ <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "allow-always"}, nil
	}
	h.line(jsonObj{"type": "control_request", "request_id": "p1", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "Edit", "tool_use_id": "toolu_e",
		"input":                  jsonObj{"file_path": "/tmp/p/a.txt"},
		"permission_suggestions": []any{jsonObj{"type": "setMode", "mode": "acceptEdits", "destination": "localSettings"}},
		"decision_reason":        "Edits need approval",
	}})
	reply := rec(rec(h.waitWritten(t, controlReply("p1"))["response"])["response"])
	if reply["behavior"] != "allow" || reply["toolUseID"] != "toolu_e" {
		t.Fatalf("reply = %v", reply)
	}
	perms := arr(reply["updatedPermissions"])
	if len(perms) != 1 || rec(perms[0])["destination"] != "session" || rec(perms[0])["mode"] != "acceptEdits" {
		t.Fatalf("permissions = %v", perms)
	}
	a := h.host.approvals[0]
	if a.ID != "toolu_e" || a.Title != "Edit: /tmp/p/a.txt" || !a.CanAlwaysAllow || a.ReadOnly || a.Reason != "Edits need approval" {
		t.Fatalf("approval = %+v", a)
	}

	// A side chat is told when a tool only looks; a denial carries the user's words.
	h.host.approve = func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "deny", Message: "Not that folder"}, nil
	}
	h.c.opts.SideChat = true
	h.line(jsonObj{"type": "control_request", "request_id": "p2", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "Read", "tool_use_id": "toolu_r",
		"input": jsonObj{"file_path": "/etc/hosts"}, "blocked_path": "/etc/hosts", "suppress_always_allow_rule": true,
	}})
	reply = rec(rec(h.waitWritten(t, controlReply("p2"))["response"])["response"])
	if reply["behavior"] != "deny" || reply["message"] != "Not that folder" {
		t.Fatalf("deny reply = %v", reply)
	}
	if a := h.host.approvals[1]; !a.ReadOnly || a.CanAlwaysAllow || a.Reason != "Path: /etc/hosts" {
		t.Fatalf("read approval = %+v", a)
	}
}

func TestPlanApproval(t *testing.T) {
	h := newHarness(t)
	h.host.approve = func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "allow", Plan: "1. Edited plan"}, nil
	}
	h.line(jsonObj{"type": "control_request", "request_id": "pl1", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "ExitPlanMode", "tool_use_id": "toolu_plan",
		"input": jsonObj{"plan": "1. Original plan", "planFilePath": "/tmp/plan.md"},
	}})
	reply := rec(rec(h.waitWritten(t, controlReply("pl1"))["response"])["response"])
	if reply["behavior"] != "allow" || rec(reply["updatedInput"])["plan"] != "1. Edited plan" {
		t.Fatalf("plan reply = %v", reply)
	}
	a := h.host.approvals[0]
	if a.Plan == nil || a.Plan.Text != "1. Original plan" || a.Plan.FilePath != "/tmp/plan.md" || a.Title != "Start on this plan" {
		t.Fatalf("plan approval = %+v", a)
	}
	// Approving the plan leaves plan mode.
	mode := h.waitWritten(t, controlRequest("set_permission_mode"))
	if rec(mode["request"])["mode"] != "default" {
		t.Fatalf("mode request = %v", mode)
	}

	h.host.approve = func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "deny"}, nil
	}
	h.line(jsonObj{"type": "control_request", "request_id": "pl2", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "ExitPlanMode", "input": jsonObj{"plan": "x"},
	}})
	reply = rec(rec(h.waitWritten(t, controlReply("pl2"))["response"])["response"])
	if reply["behavior"] != "deny" || !strings.Contains(str(reply["message"]), "keep planning") {
		t.Fatalf("keep planning reply = %v", reply)
	}
}

func TestQuestionApproval(t *testing.T) {
	h := newHarness(t)
	h.host.approve = func(req core.ChatApproval, _ <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "answer", Answers: map[string]string{"Which DB?": "Postgres"}}, nil
	}
	h.line(jsonObj{"type": "assistant", "message": jsonObj{"id": "m", "content": []any{jsonObj{
		"type": "tool_use", "id": "toolu_q", "name": "AskUserQuestion", "input": jsonObj{},
	}}}})
	h.line(jsonObj{"type": "control_request", "request_id": "q1", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "AskUserQuestion", "tool_use_id": "toolu_q",
		"input": jsonObj{"questions": []any{jsonObj{
			"question": "Which DB?", "header": "Database", "multiSelect": false,
			"options": []any{
				jsonObj{"label": "Postgres", "description": "Relational"},
				jsonObj{"label": "Mongo", "description": "Documents"},
			},
		}}},
	}})
	reply := rec(rec(h.waitWritten(t, controlReply("q1"))["response"])["response"])
	if rec(rec(reply["updatedInput"])["answers"])["Which DB?"] != "Postgres" {
		t.Fatalf("answer reply = %v", reply)
	}
	q := h.host.approvals[0].Questions
	if len(q) != 1 || q[0].Header != "Database" || len(q[0].Options) != 2 || q[0].Options[1].Description != "Documents" {
		t.Fatalf("questions = %+v", q)
	}
	if h.host.approvals[0].CanAlwaysAllow {
		t.Fatal("a question can't be always allowed")
	}
	if it := h.host.item(t, "toolu_q"); it.Answers["Which DB?"] != "Postgres" {
		t.Fatalf("tool answers = %+v", it.Answers)
	}
}

func TestElicitationForm(t *testing.T) {
	h := newHarness(t)
	h.host.approve = func(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
		return core.ChatApprovalResponse{Decision: "submit", Values: map[string]any{"env": "staging"}}, nil
	}
	h.line(jsonObj{"type": "control_request", "request_id": "el1", "request": jsonObj{
		"subtype": "elicitation", "mcp_server_name": "deployer", "message": "Where to deploy?",
		"requested_schema": jsonObj{
			"type":       "object",
			"properties": jsonObj{"env": jsonObj{"type": "string", "title": "Environment", "enum": []any{"staging", "prod"}}, "force": jsonObj{"type": "boolean", "description": "Even with failing checks."}},
			"required":   []any{"env"},
		},
	}})
	reply := rec(rec(h.waitWritten(t, controlReply("el1"))["response"])["response"])
	if reply["action"] != "accept" || rec(reply["content"])["env"] != "staging" {
		t.Fatalf("elicitation reply = %v", reply)
	}
	form := h.host.approvals[0].Form
	if form == nil || len(form.Fields) != 2 {
		t.Fatalf("form = %+v", form)
	}
	env := form.Fields[0]
	if env.ID != "env" || env.Label != "Environment" || !env.Required || len(env.Options) != 2 {
		t.Fatalf("env field = %+v", env)
	}
	if force := form.Fields[1]; force.Type != "boolean" || force.Description != "Even with failing checks." || force.Options != nil {
		t.Fatalf("force field = %+v", force)
	}
	if h.host.approvals[0].Reason != "Asked by the “deployer” tool server." {
		t.Fatalf("reason = %q", h.host.approvals[0].Reason)
	}
}

func TestInterruptAbortsApprovals(t *testing.T) {
	h := newHarness(t)
	h.line(jsonObj{"type": "control_request", "request_id": "w1", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "Bash", "tool_use_id": "toolu_b", "input": jsonObj{"command": "rm -rf build"},
	}})
	// The agent withdrawing a question needs no answer.
	h.line(jsonObj{"type": "control_request", "request_id": "w2", "request": jsonObj{
		"subtype": "can_use_tool", "tool_name": "Bash", "tool_use_id": "toolu_c", "input": jsonObj{"command": "ls"},
	}})
	deadline := time.Now().Add(time.Second)
	for !h.c.waitingOnUser() && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	h.line(jsonObj{"type": "control_cancel_request", "request_id": "w2"})
	if err := h.c.Interrupt(); err != nil {
		t.Fatal(err)
	}
	reply := rec(rec(h.waitWritten(t, controlReply("w1"))["response"])["response"])
	if reply["behavior"] != "deny" || reply["interrupt"] != true {
		t.Fatalf("interrupted reply = %v", reply)
	}
	h.waitWritten(t, controlRequest("interrupt"))
	time.Sleep(20 * time.Millisecond)
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, m := range h.written {
		if controlReply("w2")(m) {
			t.Fatal("answered a withdrawn question")
		}
	}
}

func TestSignInAndRetryNotices(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "signin.jsonl")

	auth := h.host.item(t, "error:x1")
	if auth.Tone != "error" || len(auth.Fixes) != 1 || auth.Fixes[0].Kind != "sign-in" {
		t.Fatalf("auth notice = %+v", auth)
	}
	// Already reported: the turn's result doesn't say it again.
	h.host.mu.Lock()
	_, dup := h.host.items["result:x2"]
	h.host.mu.Unlock()
	if dup {
		t.Fatal("failure reported twice")
	}
	failed := h.host.item(t, "result:x3")
	if !strings.Contains(failed.Text, "Connection reset") || failed.Fixes[0].Kind != "retry" {
		t.Fatalf("failed notice = %+v", failed)
	}
	if ov := h.host.item(t, "error:x4"); len(ov.Fixes) != 1 || ov.Fixes[0].Kind != "retry" {
		t.Fatalf("overloaded notice = %+v", ov)
	}
}

func TestUsageLimit(t *testing.T) {
	h := newHarness(t)
	h.feed(t, "limit.jsonl")

	limits := []chat.Item{}
	for _, it := range h.host.ofKind("notice") {
		if strings.HasPrefix(it.ID, "limit:") {
			limits = append(limits, it)
		}
	}
	if len(limits) != 1 || !strings.HasPrefix(limits[0].Text, "Usage limit reached. It resets at ") ||
		!strings.HasSuffix(limits[0].Text, "M.") || limits[0].Limit == nil {
		t.Fatalf("limit notices = %+v", limits)
	}
	// The notice says it, so neither the failed request nor its message does.
	if said := h.host.ofKind("assistant"); len(said) != 0 || len(h.host.ofKind("notice")) != 1 {
		t.Fatalf("said again: %+v %+v", said, h.host.ofKind("notice"))
	}
}

func TestLimitNotices(t *testing.T) {
	now := time.Unix(1000, 0)
	var l limitNotices
	// Failed before anything said when it resets: the agent's own words, then the time.
	it, ok := l.failed("a", 0, "You've hit your weekly limit", now)
	if !ok || it.Text != "You've hit your weekly limit" || it.Limit != nil {
		t.Fatalf("own words: %+v %v", it, ok)
	}
	if it, ok = l.reported("a", 0, 2000); !ok || it.ID != "a" || it.Limit == nil || it.Limit.ResetsAt != 2_000_000 {
		t.Fatalf("the time, in place: %+v %v", it, ok)
	}
	if _, ok = l.failed("a", 0, "again", now); ok {
		t.Fatal("told already this turn")
	}
	// The next turn fails on the same window, which isn't reported again.
	if _, ok = l.reported("b", 1, 2000); ok {
		t.Fatal("once per window")
	}
	if it, ok = l.failed("b", 1, "", now); !ok || it.Limit == nil {
		t.Fatalf("the next turn says it too: %+v %v", it, ok)
	}
	// Words that don't read as a limit aren't used: carrying on goes by the text.
	if it, ok = l.failed("c", 2, "Try later", time.Unix(3000, 0)); !ok || it.Text != "Usage limit reached." {
		t.Fatalf("after it reset: %+v %v", it, ok)
	}
}

func TestASummaryIsOneLine(t *testing.T) {
	h := newHarness(t)
	compacting := jsonObj{"type": "system", "subtype": "status", "status": "compacting"}
	done := jsonObj{"type": "system", "subtype": "compact_boundary", "compact_metadata": jsonObj{"pre_tokens": 9000.0, "post_tokens": 900.0}}
	for _, msg := range []jsonObj{compacting, compacting, done, compacting, done, done} {
		h.c.handle(msg)
	}
	notices := h.host.ofKind("notice")
	if len(notices) != 3 {
		t.Fatalf("one line per pass, and one for the pass nothing announced: %+v", notices)
	}
	for _, it := range notices {
		if !it.Summarised {
			t.Fatalf("left behind: %+v", it)
		}
	}
}

func TestExitReportsWhy(t *testing.T) {
	h := newHarness(t)
	_, _ = h.c.stderr.Write([]byte("Error: Not logged in. Please run /login\n"))
	h.c.onExit("exit status 1")
	if h.host.closed == nil || *h.host.closed != acp.ErrSignIn {
		t.Fatalf("closed = %v", h.host.closed)
	}

	h2 := newHarness(t)
	h2.c.closing.Store(true)
	h2.c.onExit("")
	if h2.host.closed == nil || *h2.host.closed != "" {
		t.Fatalf("closing on purpose reported %v", h2.host.closed)
	}
}

func TestSendContent(t *testing.T) {
	h := newHarness(t)
	h.c.Send("look", []core.ChatImage{{MediaType: "image/png", Data: "AA"}, {MediaType: "application/pdf", Data: "BB"}}, true)
	msg := h.waitWritten(t, func(m jsonObj) bool { return str(m["type"]) == "user" })
	if msg["priority"] != "next" {
		t.Fatalf("priority = %v", msg["priority"])
	}
	blocks := arr(rec(msg["message"])["content"])
	if len(blocks) != 3 || rec(blocks[0])["type"] != "image" || rec(blocks[1])["type"] != "document" ||
		rec(blocks[2])["text"] != "look" {
		t.Fatalf("content = %v", blocks)
	}
	if !h.host.working[0] {
		t.Fatal("send didn't mark the chat working")
	}
}

func TestChatArgs(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{
		PermissionMode: chat.ModeFullAccess, Model: "sonnet", Effort: "high", ResumeID: "abc",
	}, true, true), " ")
	for _, want := range []string{
		"--output-format stream-json", "--input-format stream-json", "--permission-prompt-tool=stdio",
		"--permission-mode=bypassPermissions", "--model=sonnet", "--effort=high", "--resume=abc",
		"--include-partial-messages", "--await-initialize",
	} {
		if !strings.Contains(args, want) {
			t.Fatalf("args %q missing %q", args, want)
		}
	}
	for mode, want := range map[string]string{
		chat.ModeAsk: "default", chat.ModeAcceptEdits: "acceptEdits", chat.ModeAuto: "auto", chat.ModePlan: "plan",
	} {
		if !strings.Contains(strings.Join(chatArgs(core.ChatStartOptions{PermissionMode: mode}, false, false), " "),
			"--permission-mode="+want) {
			t.Fatalf("mode %s not mapped to %s", mode, want)
		}
	}
	if a := strings.Join(chatArgs(core.ChatStartOptions{Model: "default"}, false, false), " "); strings.Contains(a, "--model") {
		t.Fatalf("default model passed on the command line: %s", a)
	}
}

func TestMCPConfig(t *testing.T) {
	got := mcpConfig([]map[string]any{
		{"name": "qterm", "command": "/app", "args": []any{"mcp"}, "env": []any{map[string]any{"name": "QTERM_SESSION_ID", "value": "s1"}}},
		{"name": "other", "command": "npx", "args": []any{"x"}},
	}, false)
	q := rec(got["qterm"])
	if q["command"] != "/app" || q["type"] != "stdio" || q["env"].(map[string]string)["QTERM_SESSION_ID"] != "s1" {
		t.Fatalf("qterm = %v", q)
	}
	if _, ok := mcpConfig([]map[string]any{{"name": "qterm", "command": "/app"}}, true)["qterm"]; ok {
		t.Fatal("server the plugin provides passed twice")
	}
}

func TestListModels(t *testing.T) {
	h := newHarness(t)
	h.c.started(jsonObj{
		"models": []any{
			jsonObj{"value": "default", "resolvedModel": "claude-opus-5-5", "displayName": "Default (recommended)", "supportsEffort": true, "supportedEffortLevels": []any{"low", "high"}},
			jsonObj{"value": "opus", "resolvedModel": "claude-opus-5-5", "displayName": "Opus 5.5", "supportsEffort": true, "supportedEffortLevels": []any{"low", "high"}},
			jsonObj{"value": "haiku", "resolvedModel": "claude-haiku-5-5", "displayName": "Haiku 5.5"},
			jsonObj{"value": "sonnet", "resolvedModel": "claude-sonnet-5-5", "displayName": "Sonnet 5.5", "supportsEffort": true, "supportsAutoMode": true, "supportsFastMode": true, "supportedEffortLevels": []any{"high", "xhigh"}},
		},
		"commands": []any{jsonObj{"name": "compact", "description": "Compact", "argumentHint": ""}},
	})
	models, _ := h.c.ListModels()
	if len(models) != 3 || models[0].ID != "default" || models[0].Label != "Opus 5.5" || len(models[0].Efforts) != 2 ||
		models[1].ID != "haiku" || len(models[1].Efforts) != 0 {
		t.Fatalf("models = %+v", models)
	}
	if m := models[2]; !m.Ultracode || m.NoAuto || len(m.Speeds) != 1 || !models[1].NoAuto || models[1].Ultracode || models[1].Speeds != nil {
		t.Fatalf("what each can do: %+v", models)
	}
	cmds, _ := h.c.ListCommands()
	if len(cmds) != 1 || cmds[0].Name != "compact" {
		t.Fatalf("commands = %+v", cmds)
	}
	if h.c.pickerModel("claude-opus-5-5") != "default" {
		t.Fatal("running model not mapped to the picker's id")
	}
	close(h.c.done)
}

func TestTranscriptHistory(t *testing.T) {
	entries, err := readTranscript(filepath.Join("testdata", "chat", "transcript.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	items := transcriptItems(entries.messages)
	kinds := []string{}
	for _, it := range items {
		kinds = append(kinds, it.Kind+":"+it.ID)
	}
	want := []string{
		"user:u1:1", "thinking:u2:0", "tool:toolu_h1", "tool:toolu_q",
		"user:u8:0", "task:u8b:0", "notice:u8c:0", "assistant:u9:0", "tool:toolu_cut",
	}
	if strings.Join(kinds, " ") != strings.Join(want, " ") {
		t.Fatalf("items = %v\nwant %v", kinds, want)
	}
	byID := map[string]chat.Item{}
	for _, it := range items {
		byID[it.ID] = it
	}
	if u := byID["u1:1"]; u.Text != "Fix the notes file" || u.ImageCount != 1 || u.UUID != "u1" {
		t.Fatalf("user = %+v", u)
	}
	if e := byID["toolu_h1"]; e.Diff != "@@ -3,1 +3,1 @@\n-a\n+b" || e.Status != "done" {
		t.Fatalf("edit = %+v", e)
	}
	if q := byID["toolu_q"]; q.Answers["Which one?"] != "B" {
		t.Fatalf("question = %+v", q)
	}
	if c := byID["u8:0"]; c.Text != "/review 12" {
		t.Fatalf("command = %+v", c)
	}
	if task := byID["u8b:0"]; task.TaskID != "bash1" || task.Status != "failed" || task.TaskKind != "command" || task.Text != "npm test" {
		t.Fatalf("task = %+v", task)
	}
	if n := byID["u8c:0"]; n.Text != "Stopped." {
		t.Fatalf("notice = %+v", n)
	}
	// A call with no recorded result was cut off, not still running.
	if cut := byID["toolu_cut"]; cut.Status != "done" || cut.Streaming {
		t.Fatalf("cut = %+v", cut)
	}
}

func TestTranscriptPath(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, ".claude", "projects", "-Users-me-my-app")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "abc-123.jsonl"), []byte("{}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := transcriptPath("/Users/me/my_app", "abc-123"); got != filepath.Join(dir, "abc-123.jsonl") {
		t.Fatalf("path = %q", got)
	}
	// Moved sessions are found under any project.
	if got := transcriptPath("/elsewhere", "abc-123"); got == "" {
		t.Fatal("moved session not found")
	}
	if transcriptPath("/x", "../etc") != "" || transcriptPath("/x", "missing") != "" {
		t.Fatal("bad ids resolved")
	}
}

func TestBoosts(t *testing.T) {
	args := strings.Join(chatArgs(core.ChatStartOptions{AutoCompactWindow: 200, Boosts: chat.Boosts{Speed: "fast", Ultracode: true}}, false, false), " ")
	if !strings.Contains(args, `--settings={"autoCompactWindow":200,"fastMode":true,"ultracode":true}`) {
		t.Fatalf("started with %s", args)
	}
	h := newHarness(t)
	if err := h.c.SetBoosts(chat.Boosts{Speed: "fast", Ultracode: true}); err != nil {
		t.Fatal(err)
	}
	if err := h.c.SetEffort("high"); err != nil {
		t.Fatal(err)
	}
	h.mu.Lock()
	settings := rec(rec(h.written[len(h.written)-1]["request"])["settings"])
	h.mu.Unlock()
	if settings["effortLevel"] != "high" || settings["ultracode"] != true {
		t.Fatalf("a new level turns ultracode off unless it is said with it: %+v", settings)
	}
	for want, result := range map[string]jsonObj{
		"":            {"fast_mode_state": "on"},
		"paused":      {"fast_mode_state": "cooldown"},
		"paid plan":   {"fast_mode_state": "off", "fast_mode_disabled_reason": "free"},
		"isn’t avail": {"fast_mode_state": "off", "fast_mode_disabled_reason": "something new"},
	} {
		if got := whyNotFast(result); (want == "") != (got == "") || !strings.Contains(got, want) {
			t.Errorf("%v: %q", result, got)
		}
	}
}
