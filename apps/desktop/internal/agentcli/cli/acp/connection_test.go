package acp

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// The tests talk to a stand-in agent: this test binary run again as a
// process that speaks the protocol from a script picked by the prompt.

const (
	fakeAgentEnv = "QTERM_FAKE_ACP_AGENT"
	parentID     = "11111111-1111-1111-1111-111111111111"
	childID      = "22222222-2222-2222-2222-222222222222"
	// A sub-agent the agent won't load.
	unwatchableID = "33333333-3333-3333-3333-333333333333"
)

func TestMain(m *testing.M) {
	if os.Getenv(fakeAgentEnv) != "" {
		(&fakeAgent{answers: map[string]chan jsonValue{}}).serve()
		return
	}
	os.Exit(m.Run())
}

// optionsFor is a stand-in's settings with one of its models on: each has effort
// levels of its own, and it says only those.
func optionsFor(model string) []any {
	levels, usual := []any{jsonValue{"value": "low"}, jsonValue{"value": "high"}}, "low"
	if model == "deep" {
		levels, usual = append(levels, jsonValue{"value": "max"}), "high"
	}
	return []any{
		jsonValue{"id": "model", "category": "model", "currentValue": model, "options": []any{
			jsonValue{"value": "quick", "name": "Quick"}, jsonValue{"value": "deep", "name": "Deep"},
		}},
		jsonValue{"id": "effort", "category": "thought_level", "currentValue": usual, "options": levels},
	}
}

type fakeAgent struct {
	mu      sync.Mutex
	opened  int
	answers map[string]chan jsonValue
	asked   int
}

func (a *fakeAgent) send(v any) {
	a.mu.Lock()
	defer a.mu.Unlock()
	raw, _ := json.Marshal(v)
	fmt.Println(string(raw))
}

func (a *fakeAgent) update(session string, update jsonValue) {
	a.send(jsonValue{"method": "session/update", "params": jsonValue{"sessionId": session, "update": update}})
}

func (a *fakeAgent) say(session, kind, text string) {
	a.update(session, jsonValue{"sessionUpdate": kind, "content": jsonValue{"type": "text", "text": text}})
}

// askLeave asks permission for a call and returns the option picked.
func (a *fakeAgent) askLeave(session string, call jsonValue) string {
	a.mu.Lock()
	a.asked++
	id := fmt.Sprintf("perm-%d", a.asked)
	ch := make(chan jsonValue, 1)
	a.answers[id] = ch
	a.mu.Unlock()
	a.send(jsonValue{"id": id, "method": "session/request_permission", "params": jsonValue{
		"sessionId": session, "toolCall": call,
		"options": []any{
			jsonValue{"optionId": "yes", "kind": "allow_once", "name": "Allow"},
			jsonValue{"optionId": "no", "kind": "reject_once", "name": "Reject"},
		},
	}})
	return asString(asRecord((<-ch)["outcome"])["optionId"])
}

func (a *fakeAgent) serve() {
	in := bufio.NewReader(os.Stdin)
	for {
		line, err := in.ReadBytes('\n')
		if err != nil {
			return
		}
		var msg jsonValue
		if json.Unmarshal(line, &msg) != nil {
			continue
		}
		if asString(msg["method"]) == "" {
			a.mu.Lock()
			ch := a.answers[asString(msg["id"])]
			a.mu.Unlock()
			if ch != nil {
				ch <- asRecord(msg["result"])
			}
			continue
		}
		go a.answer(msg)
	}
}

func (a *fakeAgent) answer(msg jsonValue) {
	params := asRecord(msg["params"])
	result := jsonValue{}
	switch asString(msg["method"]) {
	case "initialize":
		result["agentCapabilities"] = jsonValue{"loadSession": true}
	case "session/new":
		result["sessionId"] = parentID
		result["models"] = jsonValue{"currentModelId": "small", "availableModels": []any{
			jsonValue{"modelId": "small", "name": "Small"}, jsonValue{"modelId": "big", "name": "Big"},
		}}
		if os.Getenv("FAKE_OPTIONS") != "" {
			a.mu.Lock()
			if a.opened++; a.opened > 1 {
				result["sessionId"] = childID // one opened to look around in
			}
			a.mu.Unlock()
			result["configOptions"] = optionsFor("quick")
		}
	case "session/set_config_option":
		if asString(params["configId"]) == "model" {
			result["configOptions"] = optionsFor(asString(params["value"]))
		}
	case "session/load":
		switch asString(params["sessionId"]) {
		case childID:
			a.say(childID, "user_message_chunk", "look into it")
		case unwatchableID:
			a.send(jsonValue{"id": msg["id"], "error": jsonValue{"code": -1, "message": "can't load that"}})
			return
		default:
			for i := range 12 {
				a.say(parentID, "user_message_chunk", fmt.Sprintf("q%02d", i))
				// A sub-agent's call, relayed: not a step of this conversation.
				a.update(parentID, jsonValue{"sessionUpdate": "tool_call", "toolCallId": childID + ":x", "title": "ls", "status": "completed"})
				a.say(parentID, "agent_message_chunk", fmt.Sprintf("a%02d", i))
			}
		}
	case "session/set_model":
		a.say(parentID, "agent_message_chunk", "model="+asString(params["modelId"]))
	case "session/prompt":
		text := asString(asRecord(asArray(params["prompt"])[0])["text"])
		a.run(text)
		result["stopReason"] = "end_turn"
	}
	if msg["id"] != nil {
		a.send(jsonValue{"id": msg["id"], "result": result})
	}
}

func (a *fakeAgent) run(prompt string) {
	switch prompt {
	case "commands":
		for _, command := range []string{"go test ./...", "git push"} {
			picked := a.askLeave(parentID, jsonValue{"toolCallId": command, "kind": "execute", "title": command, "rawInput": jsonValue{"command": command}})
			a.say(parentID, "agent_message_chunk", command+"="+picked+";")
		}
	case "delegate":
		a.update(parentID, jsonValue{
			"sessionUpdate": "tool_call", "toolCallId": "launch", "title": "invoke_subagent", "status": "completed",
			"rawInput": jsonValue{"Prompt": "look into it"},
		})
		// Until it is watched, its news goes nowhere.
		time.Sleep(200 * time.Millisecond)
		a.update(childID, jsonValue{"sessionUpdate": "tool_call", "toolCallId": "c1", "kind": "execute", "title": "ls", "status": "in_progress", "rawInput": jsonValue{"command": "ls"}})
		// The same call relayed to the parent.
		a.update(parentID, jsonValue{"sessionUpdate": "tool_call", "toolCallId": childID + ":c1", "title": "ls", "status": "in_progress"})
		a.update(childID, jsonValue{"sessionUpdate": "tool_call_update", "toolCallId": "c1", "status": "completed"})
		picked := a.askLeave(childID, jsonValue{"toolCallId": "c2", "kind": "execute", "title": "git push", "rawInput": jsonValue{"command": "git push"}})
		a.update(childID, jsonValue{"sessionUpdate": "tool_call_update", "toolCallId": "c2", "status": "completed"})
		a.update(childID, jsonValue{"sessionUpdate": "tool_call", "toolCallId": "c3", "title": "send_message", "status": "completed", "rawInput": jsonValue{"Message": "All good: " + picked}})
		a.update(childID, jsonValue{"sessionUpdate": "usage_update", "used": 1200, "size": 100000})
		a.say(parentID, "agent_message_chunk", "done")
	case "hand off":
		a.update(parentID, jsonValue{"sessionUpdate": "tool_call", "toolCallId": "launch", "title": "invoke_subagent", "status": "completed"})
		time.Sleep(200 * time.Millisecond)
	case "slow":
		time.Sleep(300 * time.Millisecond)
	}
	if strings.Contains(prompt, "You are the lead.") {
		a.say(parentID, "agent_message_chunk", "told;")
	}
}

// fakeChildren finds the one sub-agent the stand-in starts.
type fakeChildren struct{ id string }

func (fakeChildren) IsLaunch(call map[string]any) bool { return call["title"] == "invoke_subagent" }
func (f fakeChildren) FindChild(context.Context, string, map[string]any, func(string) bool) (Child, bool) {
	return Child{SessionID: f.id, Label: "Scout"}, true
}
func (fakeChildren) ReportOf(call map[string]any, _ string) (string, bool) {
	return asString(asRecord(call["rawInput"])["Message"]), call["title"] == "send_message"
}

type fakeHost struct {
	log *itemLog

	mu      sync.Mutex
	working bool
	tasks   int
	meta    []core.ChatMeta
	asked   []string
	allow   bool
}

func (h *fakeHost) UpsertItem(item chat.Item) { h.log.put(item) }
func (h *fakeHost) SetWorking(working bool)   { h.mu.Lock(); h.working = working; h.mu.Unlock() }
func (h *fakeHost) SetMeta(meta core.ChatMeta) {
	h.mu.Lock()
	h.meta = append(h.meta, meta)
	h.mu.Unlock()
}
func (h *fakeHost) SetResumeID(string)             {}
func (h *fakeHost) SetCommands([]core.ChatCommand) {}
func (h *fakeHost) SetContext(int, int)            {}
func (h *fakeHost) SetSuggestion(string)           {}
func (h *fakeHost) Closed(string)                  {}
func (h *fakeHost) SetBackgroundTasks(tasks []chat.BackgroundTask) {
	h.mu.Lock()
	h.tasks = max(h.tasks, len(tasks))
	h.mu.Unlock()
}
func (h *fakeHost) RequestApproval(req core.ChatApproval, _ <-chan struct{}) (core.ChatApprovalResponse, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.asked = append(h.asked, req.Title)
	if h.allow {
		return core.ChatApprovalResponse{Decision: "allow"}, nil
	}
	return core.ChatApprovalResponse{Decision: "deny"}, nil
}

func (h *fakeHost) idle() bool { h.mu.Lock(); defer h.mu.Unlock(); return !h.working }

func (h *fakeHost) find(id string) (chat.Item, bool) {
	for _, it := range h.log.all() {
		if it.ID == id {
			return it, true
		}
	}
	return chat.Item{}, false
}

func (h *fakeHost) said() string {
	var b strings.Builder
	for _, it := range h.log.all() {
		if it.Kind == "assistant" {
			b.WriteString(it.Text)
		}
	}
	return b.String()
}

func fakeProvider(agent Agent) *provider {
	agent.Bin = "qterm-no-such-agent"
	agent.FallbackPath = func() string { return os.Args[0] }
	agent.Env = map[string]string{fakeAgentEnv: "1"}
	return NewChat(agent).(*provider)
}

func startFake(t *testing.T, agent Agent, mode string) (core.ChatConnection, *fakeHost) {
	t.Helper()
	host := &fakeHost{log: newItemLog()}
	conn, err := fakeProvider(agent).StartChat(core.ChatStartOptions{SessionID: "s", Cwd: t.TempDir(), PermissionMode: mode}, host)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(conn.Close)
	return conn, host
}

func runPrompt(t *testing.T, conn core.ChatConnection, host *fakeHost, prompt string) {
	t.Helper()
	conn.Send(prompt, nil, false)
	eventually(t, "the turn to end", host.idle)
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestHistoryComesBackInOrder(t *testing.T) {
	items, err := fakeProvider(Agent{Subagents: fakeChildren{childID}}).LoadChatHistory(t.TempDir(), parentID)
	if err != nil || len(items) != 24 {
		t.Fatalf("got %d items, %v", len(items), err)
	}
	for i, it := range items {
		if want := fmt.Sprintf("%c%02d", "qa"[i%2], i/2); it.Text != want {
			t.Fatalf("item %d is %q, want %q", i, it.Text, want)
		}
		if it.Streaming {
			t.Fatalf("%q is over", it.Text)
		}
	}
}

func TestAutoModeAsksOnlyForWhatIsRisky(t *testing.T) {
	conn, host := startFake(t, Agent{}, chat.ModeAuto)
	runPrompt(t, conn, host, "commands")
	if len(host.asked) != 1 || host.asked[0] != "Run: git push" {
		t.Fatalf("asked about %v", host.asked)
	}
	if got := host.said(); got != "go test ./...=yes;git push=no;" {
		t.Fatalf("answers: %q", got)
	}
}

func TestSubAgentsAreFollowed(t *testing.T) {
	conn, host := startFake(t, Agent{Subagents: fakeChildren{childID}}, chat.ModeAsk)
	runPrompt(t, conn, host, "delegate")
	var kinds []string
	for _, it := range host.log.all() {
		kinds = append(kinds, it.Kind)
	}
	if want := []string{"tool", "report", "task", "assistant"}; !slices.Equal(kinds, want) {
		t.Fatalf("the timeline is %v", kinds)
	}
	if len(host.asked) != 1 || host.asked[0] != "Scout: Run: git push" {
		t.Fatalf("asked about %v", host.asked)
	}
	launch, ok := host.find("launch")
	if !ok || launch.Name != agentTool || launch.AgentID != childID || launch.Status != "done" || len(launch.Progress) == 0 {
		t.Fatalf("the launch shows its child: %+v", launch)
	}
	if report, ok := host.find("report:" + childID); !ok || report.Text != "All good: no" {
		t.Fatalf("the child's report: %+v", report)
	}
	if end, ok := host.find("task:" + childID); !ok || end.Status != childCompleted || end.Usage.Tokens != 1200 {
		t.Fatalf("the child's end: %+v", end)
	}
	if _, ok := host.find(childID + ":c1"); ok {
		t.Fatal("a relayed call was shown twice")
	}
	if host.tasks != 1 {
		t.Fatalf("one background task while it worked, got %d", host.tasks)
	}
	log, err := conn.(core.ChatTasks).ReadTask(childID, "agent")
	if err != nil || log.Kind != "agent" || len(log.Items) < 3 || log.Items[0].Text != "look into it" {
		t.Fatalf("the child's own record: %+v %v", log, err)
	}
}

func TestASubAgentThatCannotBeWatchedStillEnds(t *testing.T) {
	conn, host := startFake(t, Agent{Subagents: fakeChildren{unwatchableID}}, chat.ModeAsk)
	runPrompt(t, conn, host, "hand off")
	if end, ok := host.find("task:" + unwatchableID); !ok || end.Status != childCompleted {
		t.Fatalf("the child's end: %+v", end)
	}
}

func TestAModelPickedMidTurnWaitsForIt(t *testing.T) {
	conn, host := startFake(t, Agent{}, chat.ModeAsk)
	conn.Send("slow", nil, false)
	eventually(t, "the turn to start", func() bool { return !host.idle() })
	time.Sleep(50 * time.Millisecond)
	if err := conn.SetModel("big"); err != nil {
		t.Fatal(err)
	}
	if host.said() != "" {
		t.Fatal("the model changed under the turn")
	}
	eventually(t, "the model to change after it", func() bool { return host.idle() && host.said() == "model=big" })
	if ch := core.MidTurnChanges(conn); ch == nil || ch.Model || !ch.PermissionMode {
		t.Fatalf("what it says it can change: %+v", ch)
	}
	steers := &connection{agent: Agent{Steers: true}, turnsOpen: 1}
	if ch := steers.MidTurnChanges(); !ch.PermissionMode || !ch.Model || !ch.Effort || steers.waitsForTurnLocked() {
		t.Fatalf("an agent that takes messages mid-turn takes these too: %+v", ch)
	}
}

func TestAResumedConversationIsToldNewInstructions(t *testing.T) {
	for _, changed := range []bool{true, false} {
		host := &fakeHost{log: newItemLog()}
		conn, err := fakeProvider(Agent{}).StartChat(core.ChatStartOptions{
			SessionID: "s", Cwd: t.TempDir(), ResumeID: parentID, Instructions: "You are the lead.", NewInstructions: changed,
		}, host)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(conn.Close)
		runPrompt(t, conn, host, "go on")
		runPrompt(t, conn, host, "and on")
		if got := strings.Count(host.said(), "told;"); got != map[bool]int{true: 1, false: 0}[changed] {
			t.Fatalf("changed %v: told %d times", changed, got)
		}
	}
}

func TestRelayedCalls(t *testing.T) {
	for id, want := range map[string]bool{childID + ":c1": true, parentID + ":c1": false, "c1": false} {
		if isRelayedCall(id, parentID) != want {
			t.Errorf("%s relayed = %v", id, !want)
		}
	}
}
