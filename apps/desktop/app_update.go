package main

import (
	"context"
	"fmt"
	"os"
	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/procs"
	"qterm/internal/relaunch"
	"qterm/internal/update"
	"strings"
	"sync"
	"time"
)

const (
	appUpdateNotifyDelay   = 4 * time.Second
	appUpdateProgressEvent = "app:update-progress"
)

type appUpdateDL struct {
	mu      sync.Mutex
	prog    update.Progress
	cancel  context.CancelFunc
	lastPub time.Time
	// applying: the helper that installs it is waiting for the app to quit.
	applying bool
}

func (a *App) updateDL() *appUpdateDL {
	if a == nil {
		return nil
	}
	if a.upd == nil {
		a.upd = &appUpdateDL{}
	}
	return a.upd
}

func (a *App) updateContext() context.Context {
	return context.Background()
}

func (a *App) skippedAppUpdate() string {
	if a != nil && a.store != nil {
		return a.store.Get().SkippedAppUpdate
	}
	return ""
}

func (a *App) releaseChannel() string {
	if a != nil && a.store != nil {
		return update.NormalizeChannel(a.store.Get().ReleaseChannel)
	}
	return update.ChannelStable
}

func (a *App) checkAppUpdate() (update.Status, error) {
	return a.checkAppUpdateCtx(a.updateContext())
}

func (a *App) checkAppUpdateCtx(ctx context.Context) (update.Status, error) {
	current := appmode.AppVersion
	c := update.Default()
	c.UA = "Qterm/" + current + " (+https://github.com/" + update.GitHubOwner + "/" + update.GitHubRepo + ")"
	c.Channel = a.releaseChannel()
	st, err := c.Check(ctx, current, a.skippedAppUpdate())
	if err != nil {
		return st, err
	}
	if st.LatestVersion != "" {
		_ = update.RemoveStaleCache(st.LatestVersion)
		a.dropStaleDownload(st.LatestVersion)
	}
	return overlayUpdateProgress(a, st), nil
}

// GetReleaseChannel returns stable or pre.
func (a *App) GetReleaseChannel() string {
	return a.releaseChannel()
}

// SaveReleaseChannel persists the update channel (stable | pre).
func (a *App) SaveReleaseChannel(channel string) error {
	channel = update.NormalizeChannel(channel)
	return a.store.Update(func(cfg *config.AppConfig) {
		if channel == update.ChannelStable {
			cfg.ReleaseChannel = ""
			return
		}
		cfg.ReleaseChannel = channel
	})
}

// CheckForAppUpdate compares this build to the latest GitHub Release.
func (a *App) CheckForAppUpdate() (update.Status, error) {
	st, err := a.checkAppUpdate()
	if err != nil {
		return st, err
	}
	if st.Available && !st.Skipped && update.IsInstallerURL(st.DownloadURL) {
		go a.startAppUpdateDownload(st)
	}
	return st, nil
}

// FetchAppReleaseNotes returns GitHub release notes for a version (lazy, off the PTY path).
func (a *App) FetchAppReleaseNotes(version string) (string, error) {
	current := appmode.AppVersion
	c := update.Default()
	c.UA = "Qterm/" + current + " (+https://github.com/" + update.GitHubOwner + "/" + update.GitHubRepo + ")"
	return c.Notes(a.updateContext(), version)
}

func overlayUpdateProgress(a *App, st update.Status) update.Status {
	if path, ok := update.CachedReady(st.LatestVersion); ok {
		st.State = update.StateReady
		if info, err := os.Stat(path); err == nil {
			st.Bytes = info.Size()
			st.Total = info.Size()
		}
	}
	if a == nil {
		return st
	}
	dl := a.updateDL()
	if dl == nil {
		return st
	}
	dl.mu.Lock()
	p := dl.prog
	dl.mu.Unlock()
	if p.State == "" {
		return st
	}
	if p.Version != "" && st.LatestVersion != "" && update.Normalize(p.Version) != update.Normalize(st.LatestVersion) {
		return st
	}
	st.State = p.State
	st.Bytes = p.Bytes
	st.Total = p.Total
	st.Error = p.Error
	return st
}

func (a *App) dropStaleDownload(latest string) {
	dl := a.updateDL()
	if dl == nil {
		return
	}
	latest = update.Normalize(latest)
	dl.mu.Lock()
	defer dl.mu.Unlock()
	if dl.prog.Version == "" || latest == "" {
		return
	}
	if update.Normalize(dl.prog.Version) == latest {
		return
	}
	if dl.cancel != nil {
		dl.cancel()
		dl.cancel = nil
	}
	dl.prog = update.Progress{}
}

// SkipAppUpdate records a version the user does not want to be prompted about.
// Empty version clears the skip.
func (a *App) SkipAppUpdate(version string) error {
	if a == nil || a.store == nil {
		return nil
	}
	version = update.Normalize(strings.TrimSpace(version))
	if version != "" {
		a.cancelAppUpdateDownload()
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.SkippedAppUpdate = version
	})
}

// StartAppUpdateDownload begins a background DMG fetch. Off the PTY path.
func (a *App) StartAppUpdateDownload() error {
	st, err := a.checkAppUpdate()
	if err != nil {
		return err
	}
	if !st.Available {
		return nil
	}
	a.startAppUpdateDownload(st)
	return nil
}

// updateClickCheck is how long a click on Restart waits to learn whether
// something newer than the downloaded update is out.
const updateClickCheck = 15 * time.Second

// ApplyAppUpdateAndRestart replaces this Mac app from the downloaded DMG after quit.
func (a *App) ApplyAppUpdateAndRestart() error {
	if a == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(a.updateContext(), updateClickCheck)
	st, err := a.checkAppUpdateCtx(ctx)
	cancel()
	path, ok := "", false
	if err == nil {
		path, ok = update.CachedReady(st.LatestVersion)
	}
	if st.LatestVersion == "" || !ok {
		// Offline, or something newer is still on its way: the one at hand.
		if _, path, ok = a.readyAppUpdate(); !ok {
			if err != nil {
				return err
			}
			return fmt.Errorf("The update is still downloading")
		}
	}
	a.beforeAppUpdateRestart()
	return a.restartInto(path, update.Open, relaunch.Front)
}

// readyAppUpdate is the downloaded update waiting to be installed.
func (a *App) readyAppUpdate() (version, path string, ok bool) {
	dl := a.updateDL()
	if dl == nil {
		return "", "", false
	}
	dl.mu.Lock()
	p := dl.prog
	dl.mu.Unlock()
	if p.State != update.StateReady || update.Compare(p.Version, appmode.AppVersion) <= 0 {
		return "", "", false
	}
	path, ok = update.CachedReady(p.Version)
	return p.Version, path, ok
}

// restartInto hands the downloaded update to the helper and quits. as is how
// the window comes back.
func (a *App) restartInto(path string, after update.After, as relaunch.As) error {
	a.leaveRelaunchNote(as)
	if err := a.applyUpdate(path, after); err != nil {
		a.discardRelaunchNote()
		return err
	}
	a.markQuitConfirmed()
	if a.app != nil {
		a.app.Quit()
	}
	return nil
}

// applyUpdate starts the helper, once: a second would race it for the bundle.
func (a *App) applyUpdate(path string, after update.After) error {
	dl := a.updateDL()
	dl.mu.Lock()
	defer dl.mu.Unlock()
	if dl.applying {
		return nil
	}
	if err := update.Apply(path, after); err != nil {
		return err
	}
	dl.applying = true
	return nil
}

// applyUpdateOnQuit lets a plain quit finish the job, so the next launch is
// the new version. Not one the user put off, and never over a dev build.
func (a *App) applyUpdateOnQuit() {
	if appmode.IsDev {
		return
	}
	version, path, ok := a.readyAppUpdate()
	if !ok || update.Normalize(version) == update.Normalize(a.skippedAppUpdate()) {
		return
	}
	if err := a.applyUpdate(path, update.StayClosed); err == nil {
		a.leaveProviderUpdatesForLaunch()
	}
}

func (a *App) startAppUpdateDownload(st update.Status) {
	if a == nil || !st.Available || !update.IsInstallerURL(st.DownloadURL) || a.shuttingDown {
		return
	}
	if path, ok := update.CachedReady(st.LatestVersion); ok {
		info, _ := os.Stat(path)
		p := update.Progress{Version: st.LatestVersion, State: update.StateReady}
		if info != nil {
			p.Bytes = info.Size()
			p.Total = info.Size()
		}
		a.publishUpdateProgress(p)
		return
	}
	dl := a.updateDL()
	if dl == nil {
		return
	}
	dl.mu.Lock()
	if dl.prog.State == update.StateDownloading && update.Normalize(dl.prog.Version) == update.Normalize(st.LatestVersion) {
		dl.mu.Unlock()
		return
	}
	if dl.cancel != nil {
		dl.cancel()
		dl.cancel = nil
	}
	ctx, cancel := context.WithCancel(a.updateContext())
	dl.cancel = cancel
	dl.prog = update.Progress{Version: st.LatestVersion, State: update.StateDownloading}
	dl.mu.Unlock()

	a.emitUpdateProgress(update.Progress{Version: st.LatestVersion, State: update.StateDownloading})

	go func() {
		dest, err := update.CacheFile(st.LatestVersion)
		if err != nil {
			a.publishUpdateProgress(update.Progress{Version: st.LatestVersion, State: update.StateError, Error: err.Error()})
			return
		}
		err = update.Download(ctx, st.DownloadURL, dest, func(bytes, total int64) {
			a.publishUpdateProgress(update.Progress{
				Version: st.LatestVersion,
				State:   update.StateDownloading,
				Bytes:   bytes,
				Total:   total,
			})
		})
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			a.publishUpdateProgress(update.Progress{Version: st.LatestVersion, State: update.StateError, Error: err.Error()})
			return
		}
		p := update.Progress{Version: st.LatestVersion, State: update.StateReady}
		if info, err := os.Stat(dest); err == nil {
			p.Bytes = info.Size()
			p.Total = info.Size()
		}
		a.publishUpdateProgress(p)
	}()
}

func (a *App) cancelAppUpdateDownload() {
	dl := a.updateDL()
	if dl == nil {
		return
	}
	dl.mu.Lock()
	if dl.cancel != nil {
		dl.cancel()
		dl.cancel = nil
	}
	dl.prog = update.Progress{}
	dl.mu.Unlock()
}

func (a *App) publishUpdateProgress(p update.Progress) {
	dl := a.updateDL()
	if dl == nil {
		return
	}
	now := time.Now()
	dl.mu.Lock()
	stateChange := dl.prog.State != p.State || dl.prog.Error != p.Error
	if p.State == update.StateDownloading && !stateChange && !dl.lastPub.IsZero() && now.Sub(dl.lastPub) < 200*time.Millisecond {
		dl.prog = p
		dl.mu.Unlock()
		return
	}
	dl.prog = p
	dl.lastPub = now
	dl.mu.Unlock()
	a.emitUpdateProgress(p)
}

func (a *App) emitUpdateProgress(p update.Progress) {
	if a == nil || a.app == nil || a.shuttingDown {
		return
	}
	a.emit(appUpdateProgressEvent, p)
}

// BusyTerminal is a live PTY with a non-shell child process.
type BusyTerminal struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Commands []string `json:"commands"`
}

// UpdateRisk describes running work that restarting to update would kill.
type UpdateRisk struct {
	SessionCount    int            `json:"sessionCount"`
	Busy            []BusyTerminal `json:"busy"`
	WorkingSessions []string       `json:"workingSessions,omitempty"`
}

// ListUpdateRisk reports live terminals, running child commands, and busy agent
// sessions. Off the PTY path.
func (a *App) ListUpdateRisk() UpdateRisk {
	risk := UpdateRisk{Busy: []BusyTerminal{}}
	if a == nil {
		return risk
	}
	if working := a.workingSessionNames(); len(working) > 0 {
		risk.WorkingSessions = working
	}
	if a.pty == nil {
		return risk
	}
	live := a.pty.List()
	risk.SessionCount = len(live)
	if risk.SessionCount == 0 {
		return risk
	}
	all, err := procs.List()
	if err != nil || len(all) == 0 {
		return risk
	}
	for _, s := range live {
		pid, ok := a.pty.ShellPID(s.ID)
		if !ok {
			continue
		}
		cmds := procs.ActiveCommands(pid, all)
		if len(cmds) == 0 {
			continue
		}
		name := s.Name
		if name == "" {
			name = "Terminal"
		}
		risk.Busy = append(risk.Busy, BusyTerminal{ID: s.ID, Name: name, Commands: cmds})
	}
	return risk
}

// emitAppUpdateIfAvailable looks for an update, and reports whether it could.
func (a *App) emitAppUpdateIfAvailable() bool {
	if a == nil || a.shuttingDown {
		return false
	}
	st, err := a.CheckForAppUpdate()
	if err == nil && st.Available && !st.Skipped {
		a.emit("app:update-available", st)
	}
	return err == nil
}

func (a *App) noteLaunchVersion() {
	if a == nil || a.store == nil {
		return
	}
	current := update.Normalize(appmode.AppVersion)
	if current == "" || current == "dev" {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		prev := update.Normalize(cfg.LastLaunchedAppVersion)
		if prev != "" && update.Compare(current, prev) > 0 {
			cfg.PendingUpdateFrom = prev
		}
		cfg.LastLaunchedAppVersion = current
		if update.Compare(current, cfg.IdleUpdateTried) >= 0 {
			cfg.IdleUpdateTried = ""
		}
	})
}

// ConsumeAppUpdated returns a just-installed upgrade once, then clears it.
func (a *App) ConsumeAppUpdated() update.Applied {
	if a == nil || a.store == nil {
		return update.Applied{}
	}
	cfg := a.store.Get()
	from := update.Normalize(cfg.PendingUpdateFrom)
	to := update.Normalize(appmode.AppVersion)
	if from == "" || to == "" || update.Compare(to, from) <= 0 {
		return update.Applied{}
	}
	_ = a.store.Update(func(c *config.AppConfig) {
		c.PendingUpdateFrom = ""
	})
	return update.Applied{From: from, To: to}
}
