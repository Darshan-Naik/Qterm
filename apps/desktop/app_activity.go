package main

import "sync"

// reportedActivity is the main window's view of agent sessions, built from
// the same hook states that drive the sidebar orbs.
type reportedActivity struct {
	mu      sync.Mutex
	input   map[string]struct{}
	done    map[string]struct{}
	running map[string]struct{}
}

func idSet(ids []string) map[string]struct{} {
	out := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		if id != "" {
			out[id] = struct{}{}
		}
	}
	return out
}

func sameIDSet(a, b map[string]struct{}) bool {
	if len(a) != len(b) {
		return false
	}
	for id := range a {
		if _, ok := b[id]; !ok {
			return false
		}
	}
	return true
}

// ReportAgentActivity takes which agent sessions need input, are done or are
// working. It feeds keep awake's agents mode and extensions' activity events.
func (a *App) ReportAgentActivity(input, done, running []string) {
	in, dn, run := idSet(input), idSet(done), idSet(running)
	act := &a.agentActivity
	act.mu.Lock()
	changed := !sameIDSet(act.input, in) || !sameIDSet(act.done, dn) || !sameIDSet(act.running, run)
	before := [3]map[string]struct{}{act.input, act.done, act.running}
	act.input, act.done, act.running = in, dn, run
	act.mu.Unlock()
	a.setAgentsWorking(len(run) > 0)
	if changed {
		a.emitActivityChanged()
		a.emitAppextSessionStatus(before, [3]map[string]struct{}{in, dn, run})
	}
}

// activityBucketOf places a session in the reported activity, if anywhere.
func (a *App) activityBucketOf(sessionID string) (input, done, running bool) {
	act := &a.agentActivity
	act.mu.Lock()
	defer act.mu.Unlock()
	_, input = act.input[sessionID]
	_, done = act.done[sessionID]
	_, running = act.running[sessionID]
	return input, done, running
}
