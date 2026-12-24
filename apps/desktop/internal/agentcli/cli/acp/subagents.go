package acp

import (
	"context"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/chat"
)

// Sub-agents an agent runs as conversations of their own, without saying so
// over the protocol: the call that starts one ends as soon as the child
// starts and names nothing else. Where the agent can say which conversation
// a call started, the child is loaded on the same connection, and from then
// on its steps, approvals and report stream in under its own session id.
// Each child is a background task of the parent's chat while it works.

// Subagents is how one agent's sub-agents are found.
type Subagents interface {
	// IsLaunch reports whether a call starts a sub-agent.
	IsLaunch(toolCall map[string]any) bool
	// FindChild is the conversation a launch started, once the agent has
	// recorded it. claimed are children already matched to a launch.
	FindChild(ctx context.Context, parentID string, launch map[string]any, claimed func(id string) bool) (Child, bool)
	// ReportOf is what a child said back to its parent, where toolCall is it
	// doing so.
	ReportOf(toolCall map[string]any, parentID string) (string, bool)
}

// Child is a sub-agent's conversation.
type Child struct {
	SessionID string
	Label     string
	AgentType string
}

// Status lines a launch keeps of what its child is doing.
const maxChildSteps = 50

const (
	childRunning   = "running"
	childCompleted = "completed"
	childStopped   = "stopped"
)

type childAgent struct {
	id        string
	launchID  string
	label     string
	agentType string
	startedAt time.Time
	log       *itemLog
	timeline  *timeline

	// Guarded by the tracker.
	steps     []string
	tokens    int
	toolUses  int
	openTools map[string]bool
	// Its last reply has ended with nothing left running.
	idle     bool
	reported bool
	status   string
	endedAt  time.Time
}

// relayedRE is `<conversation id>:<call id>`: a child's call relayed onto its
// parent's stream. Its own stream has it too.
var relayedRE = regexp.MustCompile(`(?i)^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):.`)

func isRelayedCall(toolCallID, parentID string) bool {
	m := relayedRE.FindStringSubmatch(toolCallID)
	return m != nil && !strings.EqualFold(m[1], parentID)
}

// childTracker follows one conversation's sub-agents.
type childTracker struct {
	agent Subagents
	conn  *connection
	ctx   context.Context
	stopf context.CancelFunc

	mu       sync.Mutex
	children map[string]*childAgent
	order    []*childAgent
	byLaunch map[string]*childAgent
	seen     map[string]bool // launches already looked into
	// Calls that started a sub-agent, as last shown: shown again, with what
	// their child has done folded in, as it gets on.
	launches map[string]chat.Item
}

func newChildTracker(agent Subagents, conn *connection) *childTracker {
	ctx, cancel := context.WithCancel(context.Background())
	return &childTracker{
		agent: agent, conn: conn, ctx: ctx, stopf: cancel,
		children: map[string]*childAgent{},
		byLaunch: map[string]*childAgent{},
		seen:     map[string]bool{},
		launches: map[string]chat.Item{},
	}
}

// launched notes a launch's item and returns it with its child folded in.
func (t *childTracker) launched(item chat.Item) chat.Item {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.launches[item.ID] = item
	return t.decorateLocked(item)
}

func (t *childTracker) decorateLocked(item chat.Item) chat.Item {
	child := t.byLaunch[item.ID]
	if child == nil {
		return item
	}
	item.AgentID = child.id
	item.Progress = slices.Clone(child.steps)
	item.Status = "done"
	if child.status == childRunning {
		item.Status = "running"
	}
	return item
}

// onParentTool is told of each of the parent's calls: one that starts a
// sub-agent has its child looked for.
func (t *childTracker) onParentTool(call jsonValue) {
	id := asString(call["toolCallId"])
	if id == "" || !t.agent.IsLaunch(call) {
		return
	}
	t.mu.Lock()
	known := t.seen[id]
	t.seen[id] = true
	t.mu.Unlock()
	if !known {
		go t.adopt(id, call)
	}
}

func (t *childTracker) adopt(launchID string, call jsonValue) {
	found, ok := t.agent.FindChild(t.ctx, t.conn.session(), call, func(id string) bool {
		t.mu.Lock()
		defer t.mu.Unlock()
		return t.children[id] != nil
	})
	if !ok || t.ctx.Err() != nil {
		return
	}
	log := newItemLog()
	child := &childAgent{
		id: found.SessionID, launchID: launchID, label: found.Label, agentType: found.AgentType,
		startedAt: time.Now(), log: log, openTools: map[string]bool{}, status: childRunning,
		// Its first message is its brief, from the parent: shown.
		timeline: newTimeline(log.put, true, "acp-child-"+found.SessionID),
	}
	t.mu.Lock()
	if t.children[child.id] != nil {
		t.mu.Unlock()
		return
	}
	t.children[child.id] = child
	t.order = append(t.order, child)
	t.byLaunch[launchID] = child
	t.mu.Unlock()
	t.showLaunch(launchID)
	t.sendTasks()
	// From here on the child streams under its own id; what it has done so
	// far is replayed first. When it can't be watched, its end shows as the
	// parent's turn ends.
	if _, err := t.conn.rpc.request("session/load", map[string]any{
		"sessionId": child.id, "cwd": t.conn.opts.Cwd, "mcpServers": []any{},
	}); err != nil {
		t.mu.Lock()
		child.idle = true
		t.mu.Unlock()
	}
}

func (t *childTracker) showLaunch(launchID string) {
	t.mu.Lock()
	item, ok := t.launches[launchID]
	item = t.decorateLocked(item)
	t.mu.Unlock()
	if ok {
		t.conn.host.UpsertItem(item)
	}
}

// find is the child a session id belongs to, or nil.
func (t *childTracker) find(sessionID string) *childAgent {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.children[sessionID]
}

// apply takes in a child's `session/update`; false when it isn't a child's.
func (t *childTracker) apply(sessionID string, update jsonValue) bool {
	child := t.find(sessionID)
	if child == nil {
		return false
	}
	child.timeline.apply(update)
	switch asString(update["sessionUpdate"]) {
	case "tool_call", "tool_call_update":
		t.onChildTool(child, update)
	case "usage_update":
		t.onChildUsage(child, update)
		return true
	case "available_commands_update", "current_mode_update", "config_option_update", "session_info_update":
		return true
	}
	t.mu.Lock()
	child.idle = false
	t.mu.Unlock()
	return true
}

func (t *childTracker) onChildTool(child *childAgent, update jsonValue) {
	id := asString(update["toolCallId"])
	if id == "" {
		return
	}
	call := child.timeline.tool(id)
	status := asString(call["status"])
	ended := status == "completed" || status == "failed"

	t.mu.Lock()
	begun := !ended && !child.openTools[id]
	if begun {
		child.openTools[id] = true
		child.toolUses++
		item := toToolItem(call)
		child.steps = append(child.steps, strings.TrimSpace(item.Name+" "+item.Summary))
		if over := len(child.steps) - maxChildSteps; over > 0 {
			child.steps = child.steps[over:]
		}
	}
	report, says := "", false
	if ended {
		delete(child.openTools, id)
		if status == "completed" && !child.reported {
			report, says = t.agent.ReportOf(call, t.conn.session())
			child.reported = says
		}
	}
	t.mu.Unlock()

	if begun {
		t.showLaunch(child.launchID)
		t.sendTasks()
	}
	if report = strings.TrimSpace(report); says && report != "" {
		// What the parent streams next starts a new item, so it shows below.
		t.conn.timeline.split()
		t.conn.host.UpsertItem(chat.Item{Kind: "report", ID: "report:" + child.id, Text: report})
	}
}

// onChildUsage is the end of one of the child's replies: once it has
// reported back with nothing left running, it is done.
func (t *childTracker) onChildUsage(child *childAgent, update jsonValue) {
	used, _ := asInt(update["used"])
	t.mu.Lock()
	// How much of its conversation it has filled: what it has taken in.
	grew := used > child.tokens
	if grew {
		child.tokens = used
	}
	child.idle = len(child.openTools) == 0
	over := child.idle && child.reported
	t.mu.Unlock()
	if over {
		t.finish(child, childCompleted)
	} else if grew {
		t.sendTasks()
	}
}

func (t *childTracker) finish(child *childAgent, status string) {
	t.mu.Lock()
	if child.status != childRunning {
		t.mu.Unlock()
		return
	}
	child.status, child.endedAt = status, time.Now()
	usage := child.usage()
	t.mu.Unlock()
	child.timeline.endTurn()
	t.conn.timeline.split()
	t.conn.host.UpsertItem(chat.Item{
		Kind: "task", ID: "task:" + child.id, TaskID: child.id, TaskKind: "agent",
		Text: child.label, Status: status, Usage: usage,
	})
	t.showLaunch(child.launchID)
	t.sendTasks()
}

func (c *childAgent) usage() *chat.TaskUsage {
	until := c.endedAt
	if until.IsZero() {
		until = time.Now()
	}
	return &chat.TaskUsage{Tokens: c.tokens, ToolUses: c.toolUses, DurationMs: until.Sub(c.startedAt).Milliseconds()}
}

func (t *childTracker) sendTasks() {
	t.mu.Lock()
	tasks := []chat.BackgroundTask{}
	for _, child := range t.order {
		if child.status == childRunning {
			tasks = append(tasks, chat.BackgroundTask{
				ID: child.id, Kind: "agent", Description: child.label, AgentType: child.agentType, Usage: child.usage(),
			})
		}
	}
	t.mu.Unlock()
	t.conn.host.SetBackgroundTasks(tasks)
}

// finishWhere ends the children it is given a status for.
func (t *childTracker) finishWhere(status func(*childAgent) string) {
	t.mu.Lock()
	ends := map[*childAgent]string{}
	for _, child := range t.order {
		if child.status == childRunning {
			if s := status(child); s != "" {
				ends[child] = s
			}
		}
	}
	order := slices.Clone(t.order)
	t.mu.Unlock()
	for _, child := range order {
		if s := ends[child]; s != "" {
			t.finish(child, s)
		}
	}
}

// parentTurnEnded: the agent holds its turn open while its children work, so
// one that sits idle when the turn ends has stopped, report or not.
func (t *childTracker) parentTurnEnded() {
	t.finishWhere(func(c *childAgent) string {
		if len(c.openTools) == 0 && (c.reported || c.idle) {
			return childCompleted
		}
		return ""
	})
}

// stopAll: interrupting the parent's turn stops its children too.
func (t *childTracker) stopAll() {
	t.finishWhere(func(c *childAgent) string {
		if c.reported && len(c.openTools) == 0 {
			return childCompleted
		}
		return childStopped
	})
}

// running reports whether a child is still at work.
func (t *childTracker) running() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return slices.ContainsFunc(t.order, func(c *childAgent) bool { return c.status == childRunning })
}

func (t *childTracker) read(taskID string) chat.TaskLog {
	child := t.find(taskID)
	if child == nil {
		return chat.TaskLog{Kind: "unavailable"}
	}
	items := child.log.all()
	if len(items) == 0 {
		return chat.TaskLog{Kind: "unavailable"}
	}
	t.mu.Lock()
	usage := child.usage()
	t.mu.Unlock()
	return chat.TaskLog{Kind: "agent", Items: items, AgentType: child.agentType, Usage: usage}
}

// stop ends one child; false when it isn't running.
func (t *childTracker) stop(taskID string) bool {
	child := t.find(taskID)
	if child == nil {
		return false
	}
	t.mu.Lock()
	running := child.status == childRunning
	t.mu.Unlock()
	if running {
		t.conn.rpc.notify("session/cancel", map[string]any{"sessionId": child.id})
		t.finish(child, childStopped)
	}
	return running
}

func (t *childTracker) close() { t.stopf() }
