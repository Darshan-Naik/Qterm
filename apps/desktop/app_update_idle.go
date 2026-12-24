package main

import (
	"regexp"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentupdate"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/automations"
	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
	"qterm/internal/procs"
	"qterm/internal/relaunch"
	"qterm/internal/sysidle"
	"qterm/internal/update"
)

// Looking for updates, and restarting into a downloaded one by itself once the
// app has been left alone with nothing running in it.
//
// Two separate questions. How long it has been quiet is followed on a slow
// clock (update.Quiet). Whether a restart would lose anything is answered
// fresh, from what is there right then. Whatever can't be told counts as in
// use: the update is still a click, or a quit, away.

const updateTick = time.Minute

// updateClock is what runUpdateClock keeps between ticks.
type updateClock struct {
	mu     sync.Mutex
	quiet  update.Quiet
	checks update.Checks

	unsavedMu sync.Mutex
	unsaved   map[string]bool // window → it holds text not saved or sent
}

// runUpdateClock looks for updates and for the moment to install one.
func (a *App) runUpdateClock() {
	a.updates.noteUse()
	time.Sleep(appUpdateNotifyDelay)
	tick := time.NewTicker(updateTick)
	defer tick.Stop()
	for !a.shuttingDown {
		a.checkUpdateIfDue(time.Now())
		a.installUpdateIfIdle()
		<-tick.C
	}
}

func (a *App) checkUpdateIfDue(now time.Time) {
	idle, known := sysidle.Idle()
	inUse := !known || idle < sysidle.Away
	a.updates.mu.Lock()
	due := a.updates.checks.Due(now, inUse)
	a.updates.mu.Unlock()
	if !due {
		return
	}
	ok := a.emitAppUpdateIfAvailable()
	a.updates.mu.Lock()
	a.updates.checks.Done(time.Now(), ok)
	a.updates.mu.Unlock()
}

func (u *updateClock) noteUse() {
	u.mu.Lock()
	u.quiet.NoteUse(time.Now())
	u.mu.Unlock()
}

// followUse takes a look at whether anyone is using the app, and reports
// whether it has been quiet long enough.
func (a *App) followUse() bool {
	idle, known := sysidle.Idle()
	if !known {
		idle = 0
	}
	now := time.Now()
	atWork, front := a.activity.AnyAtWork(), a.appIsFront()
	a.updates.mu.Lock()
	defer a.updates.mu.Unlock()
	a.updates.quiet.Follow(now, atWork, front, idle)
	return a.updates.quiet.Long(now)
}

// installUpdateIfIdle restarts into a downloaded update when nobody would
// notice.
func (a *App) installUpdateIfIdle() {
	quiet := a.followUse()
	version, path, ok := a.readyAppUpdate()
	if !quiet || !ok || !a.mayInstallUnasked(version) || !a.restartLosesNothing() {
		return
	}
	a.beforeAppUpdateRestart()
	// Waiting and listing processes takes a moment, in which someone may have
	// come back.
	if a.shuttingDown || !a.followUse() || !a.restartLosesNothing() {
		return
	}
	if err := a.store.Update(func(cfg *config.AppConfig) { cfg.IdleUpdateTried = version }); err != nil {
		return
	}
	as := a.mainWindowAs()
	after := update.OpenBehind
	if as == relaunch.Front {
		after = update.Open
	}
	if err := a.restartInto(path, after, as); err != nil {
		println("idle update:", err.Error())
	}
}

// mayInstallUnasked: the user allows it, hasn't put this version off, and it
// hasn't been tried and failed, which would restart the app over and over. A
// dev build stays the one being worked on.
func (a *App) mayInstallUnasked(version string) bool {
	if a.store == nil || appmode.IsDev {
		return false
	}
	cfg := a.store.Get()
	version = update.Normalize(version)
	return config.InstallUpdatesWhenIdleEnabled(cfg) &&
		version != update.Normalize(cfg.SkippedAppUpdate) &&
		version != update.Normalize(cfg.IdleUpdateTried) &&
		update.Compare(version, appmode.AppVersion) > 0
}

// restartLosesNothing asks everything that could be cut short, cheapest first.
func (a *App) restartLosesNothing() bool {
	return !a.workUnderWay() && !a.someoneThere() && !a.mediaPlaying() && !a.terminalsBusy()
}

func (a *App) workUnderWay() bool {
	cfg := a.store.Get()
	for _, s := range cfg.Sessions {
		if !s.Archived && a.activity.Unfinished(s.ID) {
			return true
		}
	}
	if a.botMailPending() {
		return true
	}
	// These would be cut short by the next launch.
	for _, t := range cfg.Orchestrators {
		if t.Status == orchestrators.StatusActive && t.ArchivedAt == 0 {
			return true
		}
	}
	for _, j := range cfg.BotJobs {
		if bots.LiveJob(j.Status) {
			return true
		}
	}
	if a.automations != nil {
		for _, item := range a.automations.List() {
			if len(item.Runs) > 0 && item.Runs[0].Status == automations.StatusRunning {
				return true
			}
		}
	}
	for _, p := range a.providerUpdates().State() {
		if p.Run.Status == agentupdate.RunRunning || p.Run.Status == agentupdate.RunQueued {
			return true
		}
	}
	return false
}

// someoneThere: text not saved or sent, or a window that isn't opened again at
// the next launch.
func (a *App) someoneThere() bool {
	a.updates.unsavedMu.Lock()
	unsaved := len(a.updates.unsaved) > 0
	a.updates.unsavedMu.Unlock()
	if unsaved || (a.notch != nil && a.notch.Writing()) {
		return true
	}
	if a.app == nil {
		return false
	}
	for _, w := range a.app.Window.GetAll() {
		if reopensNever(w.Name()) && w.IsVisible() {
			return true
		}
	}
	// Going full screen again takes the user to the app's Space. With the app
	// behind something else, that waits until nobody is at the machine.
	if w, ok := a.mainWindow(); ok && w.IsFullscreen() && !a.appIsFront() {
		idle, known := sysidle.Idle()
		return !known || idle < sysidle.Away
	}
	return false
}

func reopensNever(window string) bool {
	if _, _, ok := appwin.ParseExtension(window); ok {
		return true
	}
	if _, ok := appwin.ParseBrowserTab(window); ok {
		return true
	}
	base, _, _, ok := parsePanelKey(window)
	return ok && base != ""
}

const mediaPlayingJS = `Array.from(document.querySelectorAll("video,audio")).some((m) => !m.paused && !m.ended && !m.muted && m.volume > 0)`

// mediaPlaying: a page in the built-in browser is making sound.
func (a *App) mediaPlaying() bool {
	if a.browser == nil || !a.browser.HasSurface() {
		return false
	}
	for _, t := range a.browser.List(nil) {
		if !t.InApp || t.Error != "" || t.URL == "" {
			continue
		}
		if raw, err := a.browser.Evaluate(t.ID, mediaPlayingJS); err == nil && string(raw) == "true" {
			return true
		}
	}
	return false
}

// terminalsBusy reports whether a terminal is doing something: a command in
// front, or one left running behind the prompt.
func (a *App) terminalsBusy() bool {
	if a.pty == nil {
		return false
	}
	shells := make([]int, 0)
	for _, s := range a.pty.List() {
		if state := a.activity.State(s.ID); state.AgentUp {
			// What it is doing is known (see workUnderWay). One that can't be
			// picked up again would be lost all the same.
			if meta, ok := a.sessionMeta(s.ID); !ok || !resumes(meta, state) {
				return true
			}
			continue
		}
		if pid, ok := a.pty.ShellPID(s.ID); ok {
			shells = append(shells, pid)
		}
	}
	if len(shells) == 0 {
		return false
	}
	all, err := procs.List()
	return err != nil || shellsBusy(shells, all)
}

func resumes(meta config.SessionMeta, state activity.State) bool {
	return meta.AgentSessionID != "" || (meta.View == "chat" && state.LastEventAt == 0)
}

// promptHelpers are what a shell at its prompt may have under it.
var promptHelpers = regexp.MustCompile(`^-?(?:zsh|bash|fish|sh|dash|ksh|tcsh|csh|nu|login|gitstatusd.*)$`)

// shellsBusy reports whether any of these shells runs something.
func shellsBusy(shells []int, all []procs.Proc) bool {
	byPID := make(map[int]procs.Proc, len(all))
	for _, p := range all {
		byPID[p.PID] = p
	}
	for _, pid := range shells {
		shell, ok := byPID[pid]
		if !ok || (shell.Foreground != 0 && shell.Foreground != pid) {
			return true
		}
		for _, p := range procs.Descendants(pid, all) {
			if !promptHelpers.MatchString(procs.Name(p)) {
				return true
			}
		}
	}
	return false
}

// SetUnsavedWork is a window saying whether it holds text that was typed but
// not saved or sent. Only its own page knows.
func (a *App) SetUnsavedWork(window string, held bool) {
	a.updates.unsavedMu.Lock()
	defer a.updates.unsavedMu.Unlock()
	if !held {
		delete(a.updates.unsaved, window)
		return
	}
	if a.updates.unsaved == nil {
		a.updates.unsaved = map[string]bool{}
	}
	a.updates.unsaved[window] = true
}

// InstallUpdatesWhenIdle reports the setting.
func (a *App) InstallUpdatesWhenIdle() bool {
	return a.store == nil || config.InstallUpdatesWhenIdleEnabled(a.store.Get())
}

// SaveInstallUpdatesWhenIdle stores the setting.
func (a *App) SaveInstallUpdatesWhenIdle(on bool) error {
	return a.store.Update(func(cfg *config.AppConfig) { cfg.InstallUpdatesWhenIdle = boolPtr(on) })
}
