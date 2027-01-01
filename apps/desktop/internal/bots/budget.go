package bots

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

// How much a bot does itself in one turn. A bot is there to be talked to, and
// its instructions say to hand work over; left at that it would still now and
// then work through a whole task with the user waiting. So a turn has a
// budget: past a few steps the bot is told to hand the rest to a job, and past
// a few more its agent refuses further steps until it does.

const (
	nudgeSteps = 4
	nudgeAfter = 45 * time.Second
	maxSteps   = 8
	maxTime    = 90 * time.Second
	// One slow lookup is no reason to refuse the next.
	minStepsBeforeRefusing = 3
)

const overBudget = "You have done as much as a bot does itself in one turn. Hand the rest to a worker: call bot_dispatch with a brief that includes what you have found so far, tell the user in one line if they asked for this, and end your turn."

// handOverTools hand work out or say where it stands, so they never count.
// Every bot_ tool is one of them too.
var handOverTools = map[string]bool{
	"list_projects":       true,
	"list_agents":         true,
	"list_sessions":       true,
	"list_worktrees":      true,
	"suggest_worktree":    true,
	"create_worktree":     true,
	"remove_worktree":     true,
	"spawn_session":       true,
	"send_prompt":         true,
	"interrupt_session":   true,
	"rename_session":      true,
	"move_session":        true,
	"reopen_session":      true,
	"pin_session":         true,
	"archive_session":     true,
	"add_project":         true,
	"update_project":      true,
	"remove_project":      true,
	"list_orchestrators":  true,
	"manage_orchestrator": true,
	"read_settings":       true,
	"update_settings":     true,
	"list_shared_mcp":     true,
	"update_shared_mcp":   true,
	"notify_user":         true,
	"create_schedule":     true,
	"list_schedules":      true,
	"update_schedule":     true,
	"run_schedule":        true,
	"cancel_schedule_run": true,
	"delete_schedule":     true,
	"update_plan":         true,
	"wrap_up":             true,
	// The agent looking up a tool before it calls it.
	"ToolSearch": true,
}

// ToolName is a tool's own name, without the server prefix an agent puts in
// front of it ("mcp__qterm__bot_dispatch").
func ToolName(name string) string {
	if i := strings.LastIndex(name, "__"); i >= 0 {
		return name[i+2:]
	}
	return name
}

func isHandOver(tool string) bool {
	name := ToolName(tool)
	// automations_: the schedule tools' former names (see control's formerTools).
	return strings.HasPrefix(name, "bot_") || strings.HasPrefix(name, "automations_") || handOverTools[name]
}

// TurnState is where a bot's own conversation stands.
type TurnState int

const (
	TurnIdle TurnState = iota
	TurnWorking
	// TurnWaiting is mid-turn but stopped on the user, which isn't the bot
	// being slow.
	TurnWaiting
)

type turnBudget struct {
	// id is what the jobs sent out in the turn go together by.
	id        string
	startedAt time.Time
	pausedAt  time.Time
	steps     int
	allowed   int
	nudged    bool
}

func (t *turnBudget) spent(now time.Time) time.Duration {
	if !t.pausedAt.IsZero() {
		now = t.pausedAt
	}
	return now.Sub(t.startedAt)
}

// Budgets follows each bot's turn, by the session its conversation is in.
type Budgets struct {
	mu    sync.Mutex
	now   func() time.Time
	turns map[string]*turnBudget
	last  int
}

// NewBudgets returns an empty set. now is the clock (nil: the real one).
func NewBudgets(now func() time.Time) *Budgets {
	if now == nil {
		now = time.Now
	}
	return &Budgets{now: now, turns: map[string]*turnBudget{}}
}

func (b *Budgets) freshLocked() *turnBudget {
	b.last++
	now := b.now()
	return &turnBudget{id: fmt.Sprintf("%d-%d", now.UnixMilli(), b.last), startedAt: now}
}

// Turn names the turn a bot is on, "" when it is on none.
func (b *Budgets) Turn(sessionID string) string {
	b.mu.Lock()
	defer b.mu.Unlock()
	if t := b.turns[sessionID]; t != nil {
		return t.id
	}
	return ""
}

// Follow moves a bot's conversation to state. A turn starts its budget, waiting
// on the user stops the clock, and ending drops it.
func (b *Budgets) Follow(sessionID string, state TurnState) {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.turns[sessionID]
	switch state {
	case TurnWorking:
		if t == nil {
			b.turns[sessionID] = b.freshLocked()
		} else if !t.pausedAt.IsZero() {
			t.startedAt = t.startedAt.Add(b.now().Sub(t.pausedAt))
			t.pausedAt = time.Time{}
		}
	case TurnWaiting:
		if t != nil && t.pausedAt.IsZero() {
			t.pausedAt = b.now()
		}
	default:
		delete(b.turns, sessionID)
	}
}

// Renew starts the budget over: the user said something mid-turn, which is a
// new ask.
func (b *Budgets) Renew(sessionID string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.turns[sessionID] != nil {
		b.turns[sessionID] = b.freshLocked()
	}
}

// Step counts a step the bot began, and reports whether this is the moment to
// tell it to hand over. True at most once a turn, and only as a step starts,
// so the word lands inside the turn rather than starting another.
func (b *Budgets) Step(sessionID, tool string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.turns[sessionID]
	if t == nil || isHandOver(tool) {
		return false
	}
	t.steps++
	if t.nudged || (t.steps < nudgeSteps && t.spent(b.now()) < nudgeAfter) {
		return false
	}
	t.nudged = true
	return true
}

// Refuse is why a step may not run, or "" to let it.
func (b *Budgets) Refuse(sessionID, tool string) string {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.turns[sessionID]
	if t == nil || isHandOver(tool) {
		return ""
	}
	if t.allowed >= maxSteps || (t.allowed >= minStepsBeforeRefusing && t.spent(b.now()) >= maxTime) {
		return overBudget
	}
	t.allowed++
	return ""
}
