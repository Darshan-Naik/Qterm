package main

import (
	"encoding/json"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/hostlink"
	"qterm/internal/machines"
	"qterm/internal/sshdoor"
)

// This computer as one of the user's machines: the app itself answers their
// other computers, so they show the very sessions that are open here. They come
// in over ssh (attach_app.go is their end of it).

var errDoorShut = errors.New("This computer doesn't let others use it. Turn that on in its Qterm, under Settings, Machines.")

// makeDoor sets up who the app answers. Before anything else runs: events look
// for it from everywhere.
func (a *App) makeDoor() {
	a.makeWeb()
	a.makePhone()
	name, _ := os.Hostname()
	home, _ := os.UserHomeDir()
	build := ""
	if hosted {
		build = hostlink.OwnBuild()
	}
	a.host = hostlink.NewHost(hostlink.Hello{
		Version: appmode.AppVersion, Build: build, OS: hostOS, Arch: hostArch, App: !hosted,
		Name: strings.TrimSuffix(name, ".local"), Home: home,
	}, a.answerComputer(hostlink.MethodsOf(a)))
	a.host.Admit = func(conn net.Conn) error {
		if a.store == nil || !config.OpenToMachinesEnabled(a.store.Get()) {
			return errDoorShut
		}
		return sshdoor.Check(conn)
	}
}

// answerComputer answers the user's other computers.
func (a *App) answerComputer(methods *hostlink.Methods) func(string, []json.RawMessage) (any, error) {
	return func(method string, args []json.RawMessage) (any, error) {
		if ownWindowOnly[method] {
			return nil, errOwnWindowOnly
		}
		return methods.Call(method, args)
	}
}

// openDoor starts answering. An app that is just being replaced may still hold
// the door, so it is tried for a while.
func (a *App) openDoor() {
	if a.host == nil {
		return
	}
	dir := a.store.DataDir()
	go func() {
		for range 30 {
			if a.shuttingDown {
				return
			}
			release, err := hostlink.Hold(dir)
			if err == nil {
				a.releaseDoor.Store(&release)
				if err := a.host.Listen(dir); err != nil {
					println("machines: not answering other computers:", err.Error())
				}
				return
			}
			time.Sleep(time.Second)
		}
	}()
}

func (a *App) closeDoor() {
	a.webDoor.Close()
	if a.web != nil {
		a.web.Close()
	}
	a.closePhone()
	if a.host != nil {
		a.host.Close()
	}
	if release := a.releaseDoor.Swap(nil); release != nil {
		(*release)()
	}
}

// OpenToMachines reports whether the user's other computers may use this one.
func (a *App) OpenToMachines() bool {
	return a.store == nil || config.OpenToMachinesEnabled(a.store.Get())
}

// SaveOpenToMachines sets that. Turned off, those connected are let go.
func (a *App) SaveOpenToMachines(on bool) error {
	if err := a.updateSetting(func(cfg *config.AppConfig) { cfg.OpenToMachines = boolPtr(on) }); err != nil {
		return err
	}
	if !on && a.host != nil {
		a.host.LetGo()
	}
	return nil
}

// takeInHost takes over from a host that was put on this computer before the
// app was: its projects and sessions become the app's, and the host goes. One
// with agents at work is left to finish first.
func (a *App) takeInHost() {
	base, err := os.UserConfigDir()
	home, err2 := os.UserHomeDir()
	if err != nil || err2 != nil {
		return
	}
	a.takeInHostFrom(filepath.Join(base, appmode.HostDataDir), machines.HostProgram(home))
}

func (a *App) takeInHostFrom(dir, program string) {
	if _, err := config.ReadFrom(dir); err != nil {
		return
	}
	if err := hostlink.Retire(dir); err != nil {
		return
	}
	var release func()
	for {
		if a.shuttingDown {
			return
		}
		var err error
		if release, err = hostlink.Hold(dir); err == nil {
			break
		}
		time.Sleep(time.Second)
	}
	defer release()
	// Read again: it may have been at work until now.
	from, err := config.ReadFrom(dir)
	if err != nil {
		return
	}
	var added []config.SessionMeta
	_ = a.store.Update(func(cfg *config.AppConfig) { added = config.TakeIn(cfg, from) })
	for _, s := range added {
		moveInto(filepath.Join(dir, "scrollback", s.ID+".bin"), filepath.Join(a.store.DataDir(), "scrollback"))
	}
	for _, kept := range []string{"chat-images", "chat-handoffs"} {
		files, _ := filepath.Glob(filepath.Join(dir, kept, "*"))
		for _, f := range files {
			moveInto(f, filepath.Join(a.store.DataDir(), kept))
		}
	}
	for i, s := range added {
		if !s.Archived {
			a.restoreSession(i, s)
		}
	}
	// The agents' hooks were the host's to hear.
	agentcli.RefreshInstalledRelays(a.store.DataDir())
	_ = os.Remove(program)
	_ = os.Remove(filepath.Dir(program))
	// Kept, out of the way, in case anything of it is missed.
	old := dir + ".moved"
	_ = os.RemoveAll(old)
	_ = os.Rename(dir, old)
	a.emit("projects:changed")
	a.emit("sessions:changed")
	a.emit("sessions:archived-changed")
}

// moveInto moves a file to a folder, unless one of its name is there.
func moveInto(file, folder string) {
	to := filepath.Join(folder, filepath.Base(file))
	if _, err := os.Stat(to); err == nil {
		return
	}
	if os.MkdirAll(folder, 0o755) == nil {
		_ = os.Rename(file, to)
	}
}
