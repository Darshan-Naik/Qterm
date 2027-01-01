//go:build !engine

package main

import "time"

// A bot's face is for reaching it from another app. With one of the app's own
// windows in front the Bots section is a click away, so the faces step aside.
// Focus moving between windows is a blur then a focus with a gap between,
// so the answer is read once it settles, and faces don't flash on the way.
const botFrontSettle = 120 * time.Millisecond

// onFocusChange is told when the main window gains or loses the keyboard, and
// when the app comes forward or is left.
func (a *App) onFocusChange() {
	if a == nil || !a.running() {
		return
	}
	a.syncNotchFront()
	a.botFrontMu.Lock()
	defer a.botFrontMu.Unlock()
	if a.botFrontTimer != nil {
		a.botFrontTimer.Stop()
	}
	a.botFrontTimer = time.AfterFunc(botFrontSettle, func() {
		next := a.workWindowFocused()
		a.botFrontMu.Lock()
		changed := next != a.appInFront
		a.appInFront = next
		a.botFrontMu.Unlock()
		if changed {
			_ = a.SyncBotOverlays()
		}
	})
}

// workInFront reports whether a window the user works in is the one in front.
func (a *App) workInFront() bool {
	if a == nil {
		return false
	}
	a.botFrontMu.Lock()
	defer a.botFrontMu.Unlock()
	return a.appInFront
}
