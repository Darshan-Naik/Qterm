package acp

import (
	"sync"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

type subHost struct {
	mu    sync.Mutex
	items map[string]chat.Item
	tasks []chat.BackgroundTask
}

func (h *subHost) UpsertItem(it chat.Item) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.items == nil {
		h.items = map[string]chat.Item{}
	}
	h.items[it.ID] = it
}
func (h *subHost) SetWorking(bool)                {}
func (h *subHost) SetMeta(core.ChatMeta)          {}
func (h *subHost) SetResumeID(string)             {}
func (h *subHost) SetCommands([]core.ChatCommand) {}
func (h *subHost) SetContext(int, int)            {}
func (h *subHost) SetSuggestion(string)           {}
func (h *subHost) SetBackgroundTasks(t []chat.BackgroundTask) {
	h.mu.Lock()
	h.tasks = t
	h.mu.Unlock()
}
func (h *subHost) RequestApproval(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
	return core.ChatApprovalResponse{}, nil
}
func (h *subHost) Closed(string) {}

type stubSubagents struct{}

func (stubSubagents) IsLaunch(tc map[string]any) bool {
	return asString(tc["title"]) == "invoke_subagent"
}
func (stubSubagents) FindChild(string, map[string]any, map[string]struct{}, <-chan struct{}) (SubagentChild, bool) {
	return SubagentChild{}, false
}
func (stubSubagents) ReportOf(tc map[string]any, _ string) (string, bool) {
	if asString(tc["title"]) != "send_message" {
		return "", false
	}
	return asString(asRecord(tc["rawInput"])["Message"]), true
}

const parentConv = "11111111-1111-1111-1111-111111111111"
const childConv = "22222222-2222-2222-2222-222222222222"

func TestIsRelayedCall(t *testing.T) {
	if !IsRelayedCall(childConv+":call-1", parentConv) {
		t.Fatal("a child's call on the parent's stream is relayed")
	}
	if IsRelayedCall(parentConv+":call-1", parentConv) {
		t.Fatal("the parent's own call is not relayed")
	}
	if IsRelayedCall("call-1", parentConv) {
		t.Fatal("a plain call id is not relayed")
	}
}

func TestSubagentFollowsChildToItsReport(t *testing.T) {
	host := &subHost{}
	split := 0
	tr := newSubagentTracker(stubSubagents{}, nil, host, "/tmp", func() string { return parentConv }, func() { split++ })

	launch := tr.showLaunch(chat.Item{Kind: "tool", ID: "launch", Name: "Agent", Status: "done"})
	if launch.AgentID != "" {
		t.Fatal("no child yet")
	}
	// Adopt the child as FindChild would have.
	child := &subChild{id: childConv, launchID: "launch", label: "Researcher", items: map[string]chat.Item{}, openTools: map[string]struct{}{}, status: "running"}
	child.timeline = newTimeline(func(it chat.Item) {
		if _, ok := child.items[it.ID]; !ok {
			child.order = append(child.order, it.ID)
		}
		child.items[it.ID] = it
	}, true, "child")
	tr.children[child.id] = child
	tr.byLaunch["launch"] = child

	if !tr.owns(childConv) || tr.owns(parentConv) {
		t.Fatal("owns only its children")
	}
	tr.apply(childConv, jsonValue{"sessionUpdate": "tool_call", "toolCallId": "c1", "kind": "execute", "title": "ls", "rawInput": jsonValue{"command": "ls"}, "status": "in_progress"})
	if got := host.items["launch"]; got.AgentID != childConv || got.Status != "running" || len(got.Progress) != 1 {
		t.Fatalf("launch decorated with the child's step: %+v", got)
	}
	if len(host.tasks) != 1 || host.tasks[0].Description != "Researcher" {
		t.Fatalf("child is a background task: %+v", host.tasks)
	}
	tr.apply(childConv, jsonValue{"sessionUpdate": "tool_call_update", "toolCallId": "c1", "status": "completed"})
	tr.apply(childConv, jsonValue{"sessionUpdate": "tool_call", "toolCallId": "c2", "title": "send_message", "rawInput": jsonValue{"Message": "Found it."}, "status": "completed"})
	if host.items["report:"+childConv].Text != "Found it." {
		t.Fatalf("report shown in the parent: %+v", host.items)
	}
	tr.apply(childConv, jsonValue{"sessionUpdate": "usage_update", "used": 1200, "size": 100000})
	if host.items["task:"+childConv].Status != "completed" {
		t.Fatalf("child finished once it reported and went idle: %+v", host.items["task:"+childConv])
	}
	if len(host.tasks) != 0 {
		t.Fatalf("no tasks left: %+v", host.tasks)
	}
	if got := host.items["launch"]; got.Status != "done" {
		t.Fatalf("launch done: %+v", got)
	}
	log := tr.read(childConv)
	if log.Kind != "agent" || len(log.Items) == 0 || log.Usage.Tokens != 1200 {
		t.Fatalf("child's log readable: %+v", log)
	}
	if split == 0 {
		t.Fatal("parent split before the report")
	}
}
