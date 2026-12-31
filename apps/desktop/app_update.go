package main

import (
	"context"
	"errors"
	"time"

	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/procs"
	"qterm/internal/relaunch"
	"qterm/internal/update"
)

const (
	appUpdateNotifyDelay  = 4 * time.Second
	appUpdateChangedEvent = "app:update-changed"
	// updateClickCheck is how long a click on Update waits to learn whether
	// something newer than the downloaded one is out.
	updateClickCheck = 15 * time.Second
)

// AppUpdateResult says how a restart into an update went. It only comes back
// when there was none: with no message, the user chose to stay.
type AppUpdateResult struct {
	OK      bool   `json:"ok"`
	Message string `json:"message"`
}

func canSelfUpdate() bool {
	_, inBundle := update.RunningAppBundle()
	return inBundle && !appmode.IsDev
}

func updateUserAgent() string {
	return "Qterm/" + appmode.AppVersion + " (+https://github.com/" + update.GitHubOwner + "/" + update.GitHubRepo + ")"
}

func (a *App) startAppUpdates() {
	a.upd = update.NewService(update.Options{
		Current:    appmode.AppVersion,
		CanInstall: canSelfUpdate(),
		Look: func(ctx context.Context) (update.Status, error) {
			c := update.Default()
			c.UA = updateUserAgent()
			c.Channel = a.releaseChannel()
			return c.Check(ctx, appmode.AppVersion)
		},
		Fetch:  update.Fetch,
		OnDisk: update.NewestReady,
		Changed: func(st update.State) {
			if !a.shuttingDown {
				a.emit(appUpdateChangedEvent, st)
			}
		},
	})
	if canSelfUpdate() {
		go func() { _ = update.RemoveInstalled(appmode.AppVersion) }()
	}
	if a.consumeAppUpdated() {
		a.upd.NoteUpdated()
	}
	go a.runUpdateClock()
}

func (a *App) releaseChannel() string {
	if a != nil && a.store != nil {
		return update.NormalizeChannel(a.store.Get().ReleaseChannel)
	}
	return update.ChannelStable
}

// GetReleaseChannel returns stable or pre.
func (a *App) GetReleaseChannel() string {
	return a.releaseChannel()
}

// SaveReleaseChannel persists the update channel (stable | pre).
func (a *App) SaveReleaseChannel(channel string) error {
	channel = update.NormalizeChannel(channel)
	return a.updateSetting(func(cfg *config.AppConfig) {
		if channel == update.ChannelStable {
			cfg.ReleaseChannel = ""
			return
		}
		cfg.ReleaseChannel = channel
	})
}

// AppUpdateState is where the updater stands.
func (a *App) AppUpdateState() update.State {
	if a.upd == nil {
		return update.State{Status: update.StatusIdle, CurrentVersion: update.Normalize(appmode.AppVersion)}
	}
	return a.upd.State()
}

// CheckForAppUpdate looks for a newer release because someone asked, and
// answers them: the answer can say "error" or "up-to-date", which the shared
// state never does.
func (a *App) CheckForAppUpdate() update.State {
	if a.upd == nil {
		return a.AppUpdateState()
	}
	st, _ := a.upd.Check(context.Background())
	return st
}

// StartAppUpdateDownload fetches the update that was found, again after a
// failure.
func (a *App) StartAppUpdateDownload() update.State {
	if a.upd == nil {
		return a.AppUpdateState()
	}
	a.upd.Download()
	return a.upd.State()
}

// DismissAppUpdated is the window having said that the app was updated.
func (a *App) DismissAppUpdated() update.State {
	if a.upd == nil {
		return a.AppUpdateState()
	}
	return a.upd.Dismiss()
}

// FetchAppReleaseNotes returns GitHub release notes for a version (lazy, off the PTY path).
func (a *App) FetchAppReleaseNotes(version string) (string, error) {
	c := update.Default()
	c.UA = updateUserAgent()
	return c.Notes(context.Background(), version)
}

// InstallAppUpdate restarts into the downloaded update, or into something
// newer if that is out by now. It asks first when agents are at work.
func (a *App) InstallAppUpdate() AppUpdateResult {
	if a.upd == nil {
		return AppUpdateResult{Message: "The app is not ready."}
	}
	if !a.upd.State().CanInstall {
		return AppUpdateResult{Message: "A development build can't replace itself."}
	}
	a.upd.FetchNewer(updateClickCheck)
	if _, _, ok := a.upd.Ready(); !ok {
		if msg := a.upd.State().Message; msg != "" {
			return AppUpdateResult{Message: msg}
		}
		return AppUpdateResult{Message: "No update is ready yet."}
	}
	if !a.confirmRestart() {
		return AppUpdateResult{}
	}
	version, path, ok := a.upd.BeginInstall()
	if !ok {
		return AppUpdateResult{Message: "The update is already being installed."}
	}
	a.providerUpdates().WaitForUpdates(providerUpdateFinishWait)
	a.leaveProviderUpdatesForLaunch()
	if err := a.restartInto(version, path, update.Open, relaunch.Front); err != nil {
		return AppUpdateResult{Message: err.Error()}
	}
	return AppUpdateResult{OK: true}
}

// restartInto hands the downloaded update to the helper and quits. as is how
// the window comes back. The caller has claimed the install.
func (a *App) restartInto(version, path string, after update.After, as relaunch.As) error {
	a.noteUpdateTried(version)
	a.leaveRelaunchNote(as)
	if err := update.Apply(path, after); err != nil {
		update.Log("could not start the install", err)
		a.discardRelaunchNote()
		a.upd.CancelInstall()
		return err
	}
	a.markQuitConfirmed()
	if a.app != nil {
		a.app.Quit()
	}
	return nil
}

// noteUpdateTried remembers what was installed. Should the next launch still
// be this version, that one is never tried again unasked: it would restart the
// app over and over.
func (a *App) noteUpdateTried(version string) {
	if a.store != nil {
		_ = a.store.Update(func(cfg *config.AppConfig) { cfg.IdleUpdateTried = update.Normalize(version) })
	}
}

// applyUpdateOnQuit lets a plain quit finish the job, so the next launch is
// the new version: quitting and opening again is how most people restart.
func (a *App) applyUpdateOnQuit() {
	if a.upd == nil {
		return
	}
	version, path, ok := a.upd.BeginInstall()
	if !ok {
		return
	}
	a.noteUpdateTried(version)
	if err := update.Apply(path, update.StayClosed); err != nil {
		update.Log("could not start the install on quit", err)
		return
	}
	a.leaveProviderUpdatesForLaunch()
}

// BusyTerminal is a live PTY with a non-shell child process.
type BusyTerminal struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Commands []string `json:"commands"`
}

// ListBusyTerminals reports the terminals running a command.
func (a *App) ListBusyTerminals() ([]BusyTerminal, error) {
	busy := []BusyTerminal{}
	if a == nil || a.pty == nil {
		return busy, nil
	}
	live := a.pty.List()
	if len(live) == 0 {
		return busy, nil
	}
	all, err := procs.List()
	if err != nil {
		return nil, err
	}
	if len(all) == 0 {
		return nil, errors.New("no processes listed")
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
		busy = append(busy, BusyTerminal{ID: s.ID, Name: name, Commands: cmds})
	}
	return busy, nil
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

// consumeAppUpdated reports, once, that this launch is the first one after an
// update.
func (a *App) consumeAppUpdated() bool {
	if a == nil || a.store == nil {
		return false
	}
	from, to := update.Normalize(a.store.Get().PendingUpdateFrom), update.Normalize(appmode.AppVersion)
	if from == "" {
		return false
	}
	_ = a.store.Update(func(c *config.AppConfig) { c.PendingUpdateFrom = "" })
	return update.Compare(to, from) > 0
}
