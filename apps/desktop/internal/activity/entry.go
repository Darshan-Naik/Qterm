package activity

import "time"

// toolCall is a tool call still running.
type toolCall struct {
	id, name string
	doing    Status
}

// entry is what one session's events add up to.
type entry struct {
	up   bool // an agent has reported in and not left
	turn bool
	// stopped: the turn was interrupted, which some agents carry on from.
	stoppedAt time.Time
	blocked   bool
	flagged   bool
	unread    bool
	failed    bool
	notice    string
	ask       Ask
	doing     Status

	// Agents run tools in parallel and hooks can arrive out of order, so calls
	// are paired by id: the newest still running is what shows, and an end
	// that beat its own start is remembered so the start doesn't stick.
	open    []toolCall
	settled map[string]struct{}

	compacting bool
	// compactingAlone: the compaction began with no turn running, so nothing
	// but its own end will end it.
	compactingAlone bool

	agents   liveAgents
	commands int
	// startedShell: this turn put a command in the background. All there is to
	// go on when the turn's end carries no count.
	startedShell bool
	// held: the last turn ended waiting on a command it started, so the agent
	// isn't done, and will wake for it.
	held bool
	// doneAfterAgents: the turn ended with sub-agents still going. The last of
	// them ending is the real end.
	doneAfterAgents bool

	since     time.Time
	lastEvent time.Time
	published State
}

func (e *entry) endTools() { e.open, e.settled = nil, nil }

// endTurn clears what belongs to a turn. What it left running is not part of
// that, nor is a block: a late notice must not quiet a question still up.
func (e *entry) endTurn() {
	e.turn = false
	e.doing = ""
	e.compacting, e.compactingAlone = false, false
	e.startedShell = false
	e.endTools()
}

func (e *entry) endBackground() {
	e.agents = liveAgents{}
	e.commands = 0
	e.held, e.doneAfterAgents = false, false
}

// moving: the agent is doing something, so a finished turn is old news.
func (e *entry) moving() {
	e.up = true
	e.unread, e.failed = false, false
	e.held, e.doneAfterAgents = false, false
}

// resume: the agent works on past a stop it was thought to have taken.
func (e *entry) resume(at time.Time) {
	if !e.stoppedAt.IsZero() && !at.Before(e.stoppedAt.Add(straggler)) {
		e.turn = true
		e.stoppedAt = time.Time{}
	}
}

func (e *entry) unblock() { e.blocked, e.flagged, e.notice, e.ask = false, false, "", "" }

// block: the agent is stopped on the user. Some say so twice over, first with
// the question itself and then with a notice that something is up: the first
// said what it is.
func (e *entry) block(ev Event) {
	if e.blocked && e.ask != "" && ev.Ask != "" {
		return
	}
	e.up, e.blocked = true, true
	e.notice, e.ask = ev.Notice, ev.Ask
	if e.notice == "" {
		e.notice = ev.Ask.notice()
	}
}

func (e *entry) apply(ev Event) {
	e.lastEvent = ev.At
	switch ev.Kind {
	case SessionStart:
		// Also fires as a compaction ends, in the same process.
		if !e.compacting {
			e.endBackground()
		}
		e.up = true
	case SessionEnd:
		e.endTurn()
		e.endBackground()
		e.unblock()
		e.up, e.unread, e.failed = false, false, false
	case Prompt:
		e.endTurn()
		e.moving()
		e.unblock()
		e.turn, e.stoppedAt = true, time.Time{}
		e.doing = ev.Doing
	case Step:
		e.moving()
		e.unblock()
		e.turn, e.stoppedAt = true, time.Time{}
		e.doing = ev.Doing
	case ToolStart:
		e.toolStart(ev)
	case ToolEnd:
		e.toolEnd(ev)
	case ToolsEnd:
		// Ends already matched are kept: a start may still be on its way.
		e.open = nil
	case AgentStart:
		e.up = true
		if !e.turn && e.unread {
			// Woken after the turn ended: done again once it is.
			e.unread, e.doneAfterAgents = false, true
		}
		e.agents.start(ev.AgentID)
	case AgentEnd:
		// An id never counted belongs to an agent the CLI ran for itself.
		e.agents.stop(ev.AgentID)
	case CompactStart:
		e.moving()
		e.compactingAlone = !e.turn
		e.turn, e.compacting = true, true
	case CompactEnd:
		if e.compactingAlone {
			e.turn = false
		}
		e.compacting, e.compactingAlone = false, false
	case Blocked:
		e.block(ev)
	case Attention:
		e.flagged, e.notice = true, ev.Notice
	case Answered:
		e.unblock()
		e.resume(ev.At)
	case TurnEnd:
		e.turnEnd(ev)
	case TurnReminder:
		if e.blocked || e.held || e.doneAfterAgents {
			return
		}
		ended := e.turn
		e.endTurn()
		// A turn already looked at stays looked at.
		if ended && !ev.Quiet {
			e.unread = true
		}
	case TurnFailed:
		// Its agents stop with it; a command it started does not.
		if e.startedShell {
			e.commands = max(e.commands, 1)
		}
		e.endTurn()
		e.agents.clear()
		e.unblock()
		e.failed, e.unread = true, !ev.Quiet
	case Interrupted:
		e.interrupted(ev)
	}
}

func (e *entry) toolStart(ev Event) {
	if ev.AgentID != "" {
		e.agents.sawTool(ev.AgentID, ev.At)
		if !e.turn {
			return // a helper at work after the turn it belongs to ended
		}
	}
	if !e.stoppedAt.IsZero() && ev.At.Before(e.stoppedAt.Add(straggler)) {
		return // reported as the turn was being stopped, and got here after
	}
	e.moving()
	e.turn, e.stoppedAt = true, time.Time{}
	e.startedShell = e.startedShell || ev.BackgroundShell
	// It leaves a block alone. A tool that needs permission starts before the
	// question goes up, and others run beside it.
	if ev.ToolID != "" {
		if _, done := e.settled[ev.ToolID]; done {
			delete(e.settled, ev.ToolID)
			return
		}
	} else {
		e.open = nil
	}
	e.open = append(e.open, toolCall{id: ev.ToolID, name: ev.Tool, doing: ev.Doing})
}

func (e *entry) toolEnd(ev Event) {
	// The first solid evidence that a question was answered.
	e.unblock()
	if ev.AgentID == "" {
		e.resume(ev.At)
	}
	e.doing = ev.Doing
	if ev.ToolID == "" {
		e.open = nil
		return
	}
	for i, call := range e.open {
		if call.id == ev.ToolID || call.id == "" {
			e.open = append(e.open[:i:i], e.open[i+1:]...)
			return
		}
	}
	if !e.turn {
		return // its turn is over: no start is coming
	}
	if e.settled == nil {
		e.settled = map[string]struct{}{}
	}
	e.settled[ev.ToolID] = struct{}{}
}

func (e *entry) turnEnd(ev Event) {
	e.countLeft(ev.Tasks, boolInt(e.startedShell))
	waiting := e.startedShell && e.commands > 0
	e.endTurn()
	e.up, e.stoppedAt = true, time.Time{}
	// Whatever blocked the turn went with it.
	e.unblock()
	e.held, e.doneAfterAgents = waiting, !ev.Quiet && e.agents.size() > 0
	e.unread = !ev.Quiet && !e.held && !e.doneAfterAgents
}

func (e *entry) interrupted(ev Event) {
	if ev.Tasks == nil {
		e.agents.interrupt(ev.At)
	}
	// A command goes on without the turn, including one it just started.
	e.countLeft(ev.Tasks, max(e.commands, boolInt(e.startedShell)))
	e.endTurn()
	e.unblock()
	e.stoppedAt = ev.At
	// Whoever stopped it knows: there is no "done" to announce.
	e.unread, e.failed, e.held, e.doneAfterAgents = false, false, false, false
}

// countLeft takes the agent's own count of what is left running, or assumed
// when it gives none.
func (e *entry) countLeft(tasks *Tasks, assumed int) {
	if tasks == nil {
		e.commands = assumed
		return
	}
	e.agents.keep(tasks.Agents)
	e.commands = max(0, tasks.Total-tasks.Agents)
}

// settleAgents: the last sub-agent of a turn that already ended is its real
// end, unless a command is still being waited on.
func (e *entry) settleAgents() {
	if e.doneAfterAgents && e.agents.size() == 0 && !e.turn && !e.blocked && !e.held {
		e.doneAfterAgents = false
		e.unread = true
	}
}

// syncChat takes a chat's own list of what it has running.
func (e *entry) syncChat(c Chat) {
	if e.turn && c.Commands > e.commands {
		e.startedShell = true
	}
	e.agents = liveAgents{unnamed: c.Agents}
	e.commands = c.Commands
	e.held = e.held && c.Commands > 0
}

// commandsGone: what it left running was stopped. Nothing to announce: one
// that finishes wakes the agent, and whoever stopped one knows.
func (e *entry) commandsGone() { e.commands, e.held = 0, false }

func (e *entry) tool() toolCall {
	if n := len(e.open); n > 0 {
		return e.open[n-1]
	}
	return toolCall{}
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}
