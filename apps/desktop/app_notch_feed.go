package main

import (
	"qterm/internal/activity"
	"qterm/internal/notch"
)

// notchFeed is where the notch's activity comes from: what the sessions are
// doing, without what is a bot's own business.
type notchFeed struct{ app *App }

// Subscribe implements notch.Feed. The notch lists sessions by what they want
// from the user, so only a move between those lists is a change to it.
func (f notchFeed) Subscribe(changed func()) (stop func()) {
	return f.app.activity.Subscribe(func(c activity.Change) {
		if c.Before.Bucket() != c.After.Bucket() {
			changed()
		}
	})
}

// Activity implements notch.Feed.
func (f notchFeed) Activity() notch.Activity {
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

// refreshSessionNames has the menu bar and the notch show sessions and
// projects as they are called and coloured now.
func (a *App) refreshSessionNames() {
	a.scheduleTrayRefresh()
	if a.notch != nil {
		a.notch.SetActivity(notchFeed{a}.Activity())
	}
}
