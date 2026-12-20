package acp

import (
	"regexp"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Sub-agents an ACP agent runs as conversations of their own, where the
// agent doesn't announce them over the protocol (no `subagent_update`): the
// call that starts one ends as soon as the child starts and names nothing
// else. Where the agent can say which conversation a call started, the child
// is loaded on the same connection (`session/load`), and from then on its
// steps, approvals and report stream in under its own session id. Each child
// is a background task of the parent's chat while it works.

// Subagents tells the chat how to find and follow an agent's sub-agents.
type Subagents interface {
	// IsLaunch reports whether a tool call starts a sub-agent.
	IsLaunch(toolCall map[string]any) bool
	// FindChild returns the conversation a launch started, once the agent has
	// recorded it. claimed are children already matched to a launch. It gives
	// up when stop closes.
	FindChild(parentID string, launch map[string]any, claimed map[string]struct{}, stop <-chan struct{}) (SubagentChild, bool)
	// ReportOf is what a child said back to its parent, when toolCall is it
	// doing so.
	ReportOf(toolCall map[string]any, parentID string) (string, bool)
}

// SubagentChild is a sub-agent's own conversation.
type SubagentChild struct {
	SessionID string
	Label     string
	AgentType string
}

const maxSubagentSteps = 50

// `<conversation uuid>:<call id>`: a child's call relayed onto its parent's
// stream. Its own stream has it too.
var relayedRE = regexp.MustCompile(`(?i)^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):.`)

// IsRelayedCall reports whether a tool call id is another conversation's
// call relayed onto parentID's stream.
func IsRelayedCall(toolCallID, parentID string) bool {
	m := relayedRE.FindStringSubmatch(toolCallID)
	return len(m) > 1 && !strings.EqualFold(m[1], parentID)
}

type subChild struct {
	id, launchID, label, agentType string
	startedAt                      time.Time
	items                          map[string]chat.Item
	order                          []string
	timeline                       *timeline
	steps                          []string
	tokens, toolUses               int
	openTools                      map[string]struct{}
	// Its last reply has ended with nothing left running.
	idle     bool
	reported bool
	status   string // running | completed | failed | stopped
}

func (c *subChild) usage() *chat.TaskUsage {
	return &chat.TaskUsage{
		Tokens: c.tokens, ToolUses: c.toolUses,
		DurationMs: time.Since(c.startedAt).Milliseconds(),
	}
}

type subagentTracker struct {
	spec     Subagents
	rpc      *jsonRPC
	host     core.ChatHost
	cwd      string
	parentID func() string
	// A report or end is going into the parent's timeline: what the parent
	// streams after it starts a new item, so it shows below.
	splitParent func()

	mu        sync.Mutex
	children  map[string]*subChild
	byLaunch  map[string]*subChild
	launches  map[string]chat.Item
	searching map[string]struct{}
	stop      chan struct{}
	stopOnce  sync.Once
}

func newSubagentTracker(spec Subagents, rpc *jsonRPC, host core.ChatHost, cwd string, parentID func() string, splitParent func()) *subagentTracker {
	return &subagentTracker{
		spec: spec, rpc: rpc, host: host, cwd: cwd,
		parentID: parentID, splitParent: splitParent,
		children:  map[string]*subChild{},
		byLaunch:  map[string]*subChild{},
		launches:  map[string]chat.Item{},
		searching: map[string]struct{}{},
		stop:      make(chan struct{}),
	}
}

// showLaunch remembers a call that starts a sub-agent, as last shown, and
// returns it with what its child has done folded in.
func (t *subagentTracker) showLaunch(item chat.Item) chat.Item {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.launches[item.ID] = item
	return t.decorateLocked(item)
}

func (t *subagentTracker) decorateLocked(item chat.Item) chat.Item {
	child := t.byLaunch[item.ID]
	if child == nil {
		return item
	}
	item.AgentID = child.id
	if len(child.steps) > 0 {
		item.Progress = append([]string(nil), child.steps...)
	}
	switch child.status {
	case "running":
		item.Status = "running"
	case "failed":
		item.Status = "error"
	default:
		item.Status = "done"
	}
	return item
}

// reemitLocked shows a launch again, decorated.
func (t *subagentTracker) reemitLocked(launchID string) {
	if item, ok := t.launches[launchID]; ok {
		t.host.UpsertItem(t.decorateLocked(item))
	}
}

func (t *subagentTracker) sendTasksLocked() {
	running := []chat.BackgroundTask{}
	for _, child := range t.children {
		if child.status != "running" {
			continue
		}
		running = append(running, chat.BackgroundTask{
			ID: child.id, Kind: "agent", Description: child.label,
			AgentType: child.agentType, Usage: child.usage(),
		})
	}
	t.host.SetBackgroundTasks(running)
}

func (t *subagentTracker) finishLocked(child *subChild, status string) {
	if child.status != "running" {
		return
	}
	child.status = status
	t.splitParent()
	t.host.UpsertItem(chat.Item{
		Kind: "task", ID: "task:" + child.id, TaskID: child.id, TaskKind: "agent",
		Text: child.label, Status: status, Usage: child.usage(),
	})
	t.reemitLocked(child.launchID)
	t.sendTasksLocked()
}

// onParentTool looks at a parent tool call, as merged so far, for a launch.
func (t *subagentTracker) onParentTool(toolCall jsonValue) {
	launchID := asString(toolCall["toolCallId"])
	if launchID == "" {
		return
	}
	t.mu.Lock()
	_, known := t.byLaunch[launchID]
	_, looking := t.searching[launchID]
	if known || looking || !t.spec.IsLaunch(toolCall) {
		t.mu.Unlock()
		return
	}
	t.searching[launchID] = struct{}{}
	claimed := make(map[string]struct{}, len(t.children))
	for id := range t.children {
		claimed[id] = struct{}{}
	}
	t.mu.Unlock()
	go t.adopt(launchID, toolCall, claimed)
}

func (t *subagentTracker) adopt(launchID string, launch jsonValue, claimed map[string]struct{}) {
	found, ok := t.spec.FindChild(t.parentID(), launch, claimed, t.stop)
	t.mu.Lock()
	delete(t.searching, launchID)
	if !ok || t.stopped() || t.children[found.SessionID] != nil {
		t.mu.Unlock()
		return
	}
	child := &subChild{
		id: found.SessionID, launchID: launchID, label: found.Label, agentType: found.AgentType,
		startedAt: time.Now(),
		items:     map[string]chat.Item{},
		openTools: map[string]struct{}{},
		status:    "running",
	}
	prefix := found.SessionID
	if len(prefix) > 8 {
		prefix = prefix[:8]
	}
	// The child's first message is its brief, from the parent: shown.
	child.timeline = newTimeline(func(item chat.Item) {
		if _, seen := child.items[item.ID]; !seen {
			child.order = append(child.order, item.ID)
		}
		child.items[item.ID] = item
	}, true, "acp-child-"+prefix)
	t.children[child.id] = child
	t.byLaunch[launchID] = child
	t.reemitLocked(launchID)
	t.sendTasksLocked()
	t.mu.Unlock()
	// From here on the child streams under its own id; what it has done so
	// far is replayed first. If it can't be watched, its end shows when the
	// parent's turn does.
	_, _ = t.rpc.request("session/load", map[string]any{
		"sessionId": child.id, "cwd": t.cwd, "mcpServers": []any{},
	})
}

func (t *subagentTracker) stopped() bool {
	select {
	case <-t.stop:
		return true
	default:
		return false
	}
}

// owns reports whether a session id is one of the children's.
func (t *subagentTracker) owns(sessionID string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.children[sessionID] != nil
}

// apply takes a child's `session/update`.
func (t *subagentTracker) apply(sessionID string, update jsonValue) {
	t.mu.Lock()
	defer t.mu.Unlock()
	child := t.children[sessionID]
	if child == nil {
		return
	}
	kind := asString(update["sessionUpdate"])
	child.timeline.apply(update)
	if kind == "tool_call" || kind == "tool_call_update" {
		t.onChildToolLocked(child, update)
	}
	if kind != "usage_update" {
		if kind != "available_commands_update" {
			child.idle = false
		}
		return
	}
	// How much of its conversation it has filled: what it has taken in.
	if used, ok := asInt(update["used"]); ok && used > child.tokens {
		child.tokens = used
		t.sendTasksLocked()
	}
	// The end of one of the child's replies: once it has reported back with
	// nothing left running, it is done.
	child.idle = len(child.openTools) == 0
	if child.reported && child.idle {
		child.timeline.endTurn()
		t.finishLocked(child, "completed")
	}
}

func (t *subagentTracker) onChildToolLocked(child *subChild, update jsonValue) {
	id := asString(update["toolCallId"])
	if id == "" {
		return
	}
	raw := child.timeline.mergeTool(update)
	status := asString(raw["status"])
	ended := status == "completed" || status == "failed"
	if _, open := child.openTools[id]; !ended && !open {
		child.openTools[id] = struct{}{}
		child.toolUses++
		item := toToolItem(raw)
		line := item.Name
		if item.Summary != "" {
			line += " " + item.Summary
		}
		child.steps = append(child.steps, line)
		if len(child.steps) > maxSubagentSteps {
			child.steps = child.steps[len(child.steps)-maxSubagentSteps:]
		}
		t.reemitLocked(child.launchID)
		t.sendTasksLocked()
	}
	if !ended {
		return
	}
	delete(child.openTools, id)
	if status != "completed" || child.reported {
		return
	}
	report, ok := t.spec.ReportOf(raw, t.parentID())
	if !ok {
		return
	}
	child.reported = true
	if text := strings.TrimSpace(report); text != "" {
		t.splitParent()
		t.host.UpsertItem(chat.Item{Kind: "report", ID: "report:" + child.id, Text: text})
	}
}

// mergeChildTool folds the call an approval names into a child's record, and
// says whose it is.
func (t *subagentTracker) mergeChildTool(sessionID string, toolCall jsonValue) (jsonValue, string, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	child := t.children[sessionID]
	if child == nil {
		return nil, "", false
	}
	return child.timeline.mergeTool(toolCall), child.label, true
}

// isRelayed reports whether a call on the parent's stream is a child's.
func (t *subagentTracker) isRelayed(toolCallID string) bool {
	return IsRelayedCall(toolCallID, t.parentID())
}

// parentTurnEnded: the agent holds its turn open while its children work, so
// one that sits idle when the turn ends has stopped, report or not.
func (t *subagentTracker) parentTurnEnded() {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, child := range t.children {
		if len(child.openTools) == 0 && (child.reported || child.idle) {
			t.finishLocked(child, "completed")
		}
	}
}

// running reports whether a child is still at work.
func (t *subagentTracker) running() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, child := range t.children {
		if child.status == "running" {
			return true
		}
	}
	return false
}

// stopAll: the parent's turn was interrupted, which stops its children too.
func (t *subagentTracker) stopAll() {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, child := range t.children {
		status := "stopped"
		if child.reported && len(child.openTools) == 0 {
			status = "completed"
		}
		t.finishLocked(child, status)
	}
}

func (t *subagentTracker) read(taskID string) chat.TaskLog {
	t.mu.Lock()
	defer t.mu.Unlock()
	child := t.children[taskID]
	if child == nil || len(child.order) == 0 {
		return chat.TaskLog{Kind: "unavailable"}
	}
	items := make([]chat.Item, 0, len(child.order))
	for _, id := range child.order {
		items = append(items, child.items[id])
	}
	return chat.TaskLog{Kind: "agent", Items: items, AgentType: child.agentType, Usage: child.usage()}
}

func (t *subagentTracker) stopChild(taskID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	child := t.children[taskID]
	if child == nil || child.status != "running" {
		return
	}
	t.rpc.notify("session/cancel", map[string]any{"sessionId": child.id})
	t.finishLocked(child, "stopped")
}

func (t *subagentTracker) close() {
	t.stopOnce.Do(func() { close(t.stop) })
	t.host.SetBackgroundTasks(nil)
}
