package main

import (
	"sync"

	"qterm/internal/notch"
)

// notchFeed is where the notch's activity comes from: the same view of the
// sessions the menu bar icon has, without what is a bot's own business.
type notchFeed struct {
	app  *App
	mu   sync.Mutex
	subs map[int]func()
	next int
}

func newNotchFeed(a *App) *notchFeed {
	return &notchFeed{app: a, subs: map[int]func(){}}
}

// Subscribe implements notch.Feed.
func (f *notchFeed) Subscribe(changed func()) (stop func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	id := f.next
	f.next++
	f.subs[id] = changed
	return func() {
		f.mu.Lock()
		defer f.mu.Unlock()
		delete(f.subs, id)
	}
}

// changed tells subscribers the activity may differ now. Safe on nil.
func (f *notchFeed) changed() {
	if f == nil {
		return
	}
	f.mu.Lock()
	subs := make([]func(), 0, len(f.subs))
	for _, fn := range f.subs {
		subs = append(subs, fn)
	}
	f.mu.Unlock()
	for _, fn := range subs {
		fn()
	}
}

// Activity implements notch.Feed.
func (f *notchFeed) Activity() notch.Activity {
	a := f.app
	act := a.resolvedTrayActivity()
	botSessions, workers := map[string]bool{}, map[string]bool{}
	for _, b := range a.ListBots() {
		botSessions[b.SessionID] = true
	}
	for _, j := range a.ListBotJobs() {
		workers[j.SessionID] = true
	}
	rows := func(in []AgentActivityRow) []notch.Row {
		out := make([]notch.Row, 0, len(in))
		for _, r := range in {
			out = append(out, notch.Row{SessionID: r.SessionID, Name: r.Name, Project: r.Project, Color: r.Color})
		}
		return out
	}
	return notch.Activity{
		Waiting: rows(act.Input), Running: rows(act.Running), Done: rows(act.Done),
	}.ForUser(
		func(id string) bool { return botSessions[id] },
		func(id string) bool { return workers[id] },
		a.waitsOnApproval,
	)
}
