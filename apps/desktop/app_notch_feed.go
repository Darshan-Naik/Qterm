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
	act := f.app.userActivity()
	return notch.Activity{Waiting: act.Input, Running: act.Running, Done: act.Done}
}

// refreshSessionNames has the menu bar and the notch show sessions and
// projects as they are called and coloured now.
func (a *App) refreshSessionNames() {
	a.scheduleTrayRefresh()
	if a.notch != nil {
		a.notch.SetActivity(notchFeed{a}.Activity())
	}
}
