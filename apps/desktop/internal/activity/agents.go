package activity

import "time"

// straggler is how soon after a stop a call may still arrive that was on its
// way before it.
const straggler = time.Second

// liveAgents is the sub-agents one session has running, by id. Counting raw
// starts and stops is wrong both ways: stops also come for agents the CLI runs
// for itself, and a long-lived agent starts again each time it is messaged.
type liveAgents struct {
	live map[string]struct{}
	// presumed holds those taken to have ended with an interrupted turn,
	// which doesn't say so.
	presumed      map[string]struct{}
	interruptedAt time.Time
	// unnamed counts agents whose CLI gives no ids.
	unnamed int
}

func (l *liveAgents) size() int { return len(l.live) + l.unnamed }

func (l *liveAgents) start(id string) {
	if id == "" {
		l.unnamed++
		return
	}
	if l.live == nil {
		l.live = map[string]struct{}{}
	}
	delete(l.presumed, id)
	l.live[id] = struct{}{}
}

func (l *liveAgents) stop(id string) {
	if id == "" {
		l.unnamed = max(0, l.unnamed-1)
		return
	}
	delete(l.presumed, id)
	delete(l.live, id)
}

// interrupt: the turn was stopped. The agents it was waiting on go with it,
// with no event of their own. One that goes on shows itself: see sawTool.
func (l *liveAgents) interrupt(at time.Time) {
	if l.presumed == nil {
		l.presumed = map[string]struct{}{}
	}
	for id := range l.live {
		l.presumed[id] = struct{}{}
	}
	l.live, l.unnamed, l.interruptedAt = nil, 0, at
}

// sawTool: an agent made a tool call, so one taken for ended is still going.
func (l *liveAgents) sawTool(id string, at time.Time) {
	if _, ok := l.presumed[id]; ok && !at.Before(l.interruptedAt.Add(straggler)) {
		l.start(id)
	}
}

// keep: the agent says how many are left. One the user stopped is reported no
// other way. Which one it was doesn't matter: the next turn end counts again.
func (l *liveAgents) keep(n int) {
	l.unnamed = min(l.unnamed, max(0, n-len(l.live)))
	for id := range l.live {
		if len(l.live) <= n {
			return
		}
		delete(l.live, id)
	}
}

func (l *liveAgents) clear() { l.live, l.unnamed = nil, 0 }
