package main

import "time"

// A bot's face is for reaching it from another app. With the main window in
// front the Bots section is already on screen, so the faces step aside.
// Focus moving between windows is a blur then a focus with a gap between,
// so the answer is read once it settles, and faces don't flash on the way.
const botFrontSettle = 120 * time.Millisecond

func (a *App) onMainFocusChange(focused bool) {
	if a == nil {
		return
	}
	a.botFrontMu.Lock()
	defer a.botFrontMu.Unlock()
	a.botFrontWant = focused
	if a.botFrontTimer != nil {
		a.botFrontTimer.Stop()
	}
	a.botFrontTimer = time.AfterFunc(botFrontSettle, func() {
		a.botFrontMu.Lock()
		next := a.botFrontWant
		changed := next != a.appInFront
		a.appInFront = next
		a.botFrontMu.Unlock()
		if changed {
			_ = a.SyncBotOverlays()
			a.onNotchFrontChange(next)
		}
	})
}

// mainInFront reports whether the app's main window is the one in front.
func (a *App) mainInFront() bool {
	if a == nil {
		return false
	}
	a.botFrontMu.Lock()
	defer a.botFrontMu.Unlock()
	return a.appInFront
}
