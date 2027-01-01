//go:build !engine

package main

import (
	"os"
	"slices"
	"sync"
	"time"

	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/config"
	"qterm/internal/loginitem"
	"qterm/internal/relaunch"
	"qterm/internal/sysidle"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// The main window opens where it was: its place and size, on the screen it was
// on, and full screen if it was.

const (
	mainWindowWidth  = 1280
	mainWindowHeight = 800
	placeSaveDelay   = 500 * time.Millisecond
	// unlockCheckEvery is how often a launch behind the lock screen looks
	// whether it is gone: nothing says so.
	unlockCheckEvery = 5 * time.Second
)

// windowOpening is how the main window opens this launch.
type windowOpening struct {
	dir   string
	place appwin.Placement
	as    relaunch.As
	once  sync.Once

	mu    sync.Mutex
	timer *time.Timer
}

// readWindowOpening looks up the window's last place and the note a restart
// may have left. It runs before the app does.
func (a *App) readWindowOpening() {
	a.opening.as = relaunch.Front
	dir, err := config.DataDir()
	if err != nil {
		return
	}
	config.MigrateSaved(dir) // the note is written the way the last version did
	a.opening.dir = dir
	a.opening.place = appwin.LoadPlacement(dir)
	a.relaunched = relaunch.Take(dir, time.Now())
	switch {
	case a.relaunched.Window != "":
		a.opening.as = a.relaunched.Window
	case slices.Contains(os.Args[1:], loginitem.LaunchArg):
		// Opened with the machine, not by the user: it waits in the Dock.
		a.opening.as = relaunch.Hidden
	case appmode.IsDev:
		// Started by a terminal, and again on every change: never the user
		// opening it, who is working in something else.
		a.opening.as = relaunch.Behind
	}
}

// opensUnasked: nobody clicked it open, so it stays out of the way.
func (a *App) opensUnasked() bool { return a.opening.as != relaunch.Front }

// placeMainWindow fills in where the window opens.
func (a *App) placeMainWindow(opts *application.WebviewWindowOptions) {
	opts.Width, opts.Height = mainWindowWidth, mainWindowHeight
	if p := a.opening.place; p.Known() {
		opts.InitialPosition = application.WindowXY
		opts.X, opts.Y = p.Bounds.X, p.Bounds.Y
		opts.Width, opts.Height = p.Bounds.Width, p.Bounds.Height
	}
	// Shown by presentMainWindow, its own way.
	opts.Hidden = a.opensUnasked()
}

// presentMainWindow shows the window for the first time, once it has a page.
func (a *App) presentMainWindow(w application.Window) {
	a.opening.once.Do(func() {
		go func() {
			a.moveOntoScreen(w)
			if a.opening.as == relaunch.Behind && application.InvokeSyncWithResult(fullScreenInFront) {
				// It waits in the Dock for the user to come to it.
				a.opening.as = relaunch.Hidden
			}
			if a.opensUnasked() {
				// Before the window shows: it can bring one that does to the front.
				application.InvokeSync(becomeRegularApp)
			}
			switch a.opening.as {
			case relaunch.Hidden:
				a.markMainHidden()
			case relaunch.Minimized:
				w.Minimise()
			case relaunch.Behind:
				// Not Show first: that puts it in front, if only for a moment.
				application.InvokeSync(func() { sendWindowToBack(w.NativeWindow()) })
			}
			if a.opening.as == relaunch.Front || a.opening.as == relaunch.Behind {
				a.enterLastFullScreen(w)
			}
			a.trackMainWindow(w)
		}()
	})
}

// moveOntoScreen makes the window whole on a screen: the one it was on may be
// gone, or smaller than it was.
func (a *App) moveOntoScreen(w application.Window) {
	if a.app == nil {
		return
	}
	var areas []appwin.Rect
	for _, s := range a.app.Screen.GetAll() {
		area := appwin.Rect{X: s.WorkArea.X, Y: s.WorkArea.Y, Width: s.WorkArea.Width, Height: s.WorkArea.Height}
		if s.IsPrimary {
			areas = append([]appwin.Rect{area}, areas...)
		} else {
			areas = append(areas, area)
		}
	}
	was := a.opening.place.Bounds
	if !a.opening.place.Known() {
		b := w.Bounds()
		was = appwin.Rect{X: b.X, Y: b.Y, Width: b.Width, Height: b.Height}
	}
	if fit := was.Fit(areas); fit != was {
		w.SetBounds(application.Rect{X: fit.X, Y: fit.Y, Width: fit.Width, Height: fit.Height})
	}
}

// enterLastFullScreen goes full screen again if the window was. That is a
// Space of its own, and macOS doesn't make one behind the lock screen.
func (a *App) enterLastFullScreen(w application.Window) {
	if !a.opening.place.FullScreen {
		return
	}
	for sysidle.Locked() {
		time.Sleep(unlockCheckEvery)
		if a.shuttingDown {
			return
		}
	}
	w.Fullscreen()
}

// trackMainWindow remembers the window's place as it changes.
func (a *App) trackMainWindow(w application.Window) {
	soon := func(*application.WindowEvent) { a.savePlaceSoon(w) }
	w.OnWindowEvent(events.Common.WindowDidMove, soon)
	w.OnWindowEvent(events.Common.WindowDidResize, soon)
	w.OnWindowEvent(events.Common.WindowFullscreen, soon)
	w.OnWindowEvent(events.Common.WindowUnFullscreen, soon)
	w.OnWindowEvent(events.Mac.WindowDidEnterFullScreen, soon)
	w.OnWindowEvent(events.Mac.WindowDidExitFullScreen, soon)
}

func (a *App) savePlaceSoon(w application.Window) {
	a.opening.mu.Lock()
	defer a.opening.mu.Unlock()
	if a.opening.timer != nil {
		a.opening.timer.Stop()
	}
	a.opening.timer = time.AfterFunc(placeSaveDelay, func() { a.savePlace(w) })
}

func (a *App) savePlace(w application.Window) {
	if a.shuttingDown || a.opening.dir == "" || w.IsMinimised() {
		return
	}
	full := w.IsFullscreen()
	a.opening.mu.Lock()
	next := a.opening.place
	a.opening.mu.Unlock()
	next.FullScreen = full
	if !full {
		b := w.Bounds()
		next.Bounds = appwin.Rect{X: b.X, Y: b.Y, Width: b.Width, Height: b.Height}
	}
	a.opening.mu.Lock()
	changed := next != a.opening.place && next.Known()
	if changed {
		a.opening.place = next
	}
	a.opening.mu.Unlock()
	if changed {
		appwin.SavePlacement(a.opening.dir, next)
	}
}
