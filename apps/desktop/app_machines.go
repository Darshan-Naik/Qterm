package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/localmedia"
	"qterm/internal/machines"
	"qterm/internal/notify"
	"qterm/internal/tailnet"
	"qterm/internal/update"
)

// The user's other computers, and what runs on them. internal/machines does the
// work; this is where the app's windows and it meet.

// machinesChangedEvent carries every machine as it stands.
const machinesChangedEvent = "machines:changed"

// startMachines takes up the machines the user added.
func (a *App) startMachines() {
	// Brought over to be shown last time.
	_ = os.RemoveAll(a.mediaDir())
	a.machines = machines.New(machines.Options{
		SSH:     os.Getenv("QTERM_SSH"),
		Hosts:   hostPrograms(a.store.DataDir()),
		DataDir: a.store.DataDir(),
		Self:    a.host.Run(),
		Event:   a.onMachineEvent,
		Changed: func() {
			if a.machines != nil {
				a.emitHere(machinesChangedEvent, a.machines.States())
			}
		},
		PortsChanged: func(id string) { a.emitHere(eventMachinePorts, id) },
	})
	a.machines.Start(a.store.Get().Machines)
}

// hostPrograms is where the host for a machine comes from: this version's
// release, or `pnpm build:hosts` for a dev build.
func hostPrograms(dataDir string) *machines.Hosts {
	h := &machines.Hosts{
		Dir:   os.Getenv("QTERM_HOST_DIR"),
		Cache: filepath.Join(dataDir, "machines", "hosts"),
		From: "https://github.com/" + update.GitHubOwner + "/" + update.GitHubRepo +
			"/releases/download/v" + appmode.AppVersion + "/",
	}
	exe, err := os.Executable()
	if err != nil {
		return h
	}
	if resolved, rerr := filepath.EvalSymlinks(exe); rerr == nil {
		exe = resolved
	}
	exeDir := filepath.Dir(exe)
	contents := filepath.Dir(exeDir)
	for _, candidate := range []string{
		filepath.Join(contents, "Resources", "hosts.json"),
		filepath.Join(exeDir, "hosts.json"),
	} {
		if _, err := os.Stat(candidate); err == nil {
			h.Sums = candidate
			return h
		}
	}
	h.Sums = filepath.Join(contents, "Resources", "hosts.json")
	if h.Dir != "" {
		return h
	}
	// A dev build runs from somewhere under apps/desktop.
	for dir := contents; dir != filepath.Dir(dir); dir = filepath.Dir(dir) {
		if built := filepath.Join(dir, "build", "bin", "hosts"); isDir(built) {
			h.Dir = built
			break
		}
	}
	return h
}

func (a *App) onMachineEvent(name string, data json.RawMessage) {
	if a.shuttingDown {
		return
	}
	if name == machines.NewsEvent {
		var n machineNews
		if json.Unmarshal(data, &n) == nil {
			// Off the connection's own goroutine: showing it can take a while.
			go a.tellMachineNews(n)
		}
		return
	}
	if len(data) == 0 {
		a.emitHere(name)
		return
	}
	a.emitHere(name, data)
}

// ListMachines are the user's other computers, as they stand.
func (a *App) ListMachines() []machines.State {
	if a.machines == nil {
		return []machines.State{}
	}
	return a.machines.States()
}

// MachineSSHHosts are the hosts in the user's SSH config that aren't added yet.
func (a *App) MachineSSHHosts() []string {
	added := a.machineAddresses()
	out := []string{}
	for _, h := range machines.KnownHosts() {
		if !slices.Contains(added, h.Alias) {
			out = append(out, h.Alias)
		}
	}
	return out
}

// MachineTailnet are the computers on the user's Tailscale network that could be
// added. Without one there are none, and that is all there is to say of it.
func (a *App) MachineTailnet() []tailnet.Computer {
	net, err := tailnet.Read(context.Background())
	if err != nil || !net.On {
		return []tailnet.Computer{}
	}
	return machines.Suggest(net.Others, a.machineAddresses(), machines.KnownHosts())
}

func (a *App) machineAddresses() []string {
	out := []string{}
	for _, m := range a.ListMachines() {
		out = append(out, m.Address)
	}
	return out
}

// MachineAdd adds a computer and starts connecting to it, which puts Qterm's
// host on it when it isn't there.
func (a *App) MachineAdd(name, address string) (string, error) {
	meta, err := a.machines.NewMachine(name, address)
	if err != nil {
		return "", err
	}
	if err := a.store.Update(func(cfg *config.AppConfig) { cfg.Machines = append(cfg.Machines, meta) }); err != nil {
		return "", err
	}
	a.machines.Add(meta)
	return meta.ID, nil
}

func (a *App) saveMachine(id string, change func(*config.MachineMeta)) error {
	return a.store.Update(func(cfg *config.AppConfig) {
		// Copied first: what others read of the config isn't written over.
		cfg.Machines = slices.Clone(cfg.Machines)
		for i := range cfg.Machines {
			if cfg.Machines[i].ID == id {
				change(&cfg.Machines[i])
			}
		}
	})
}

// MachineRename gives a machine another name.
func (a *App) MachineRename(id, name string) error {
	if name = strings.TrimSpace(name); name == "" {
		return nil
	}
	if err := a.machines.Rename(id, name); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Name = name })
}

// MachineSetAddress has a machine be at another address, and connects there.
func (a *App) MachineSetAddress(id, address string) error {
	address = strings.TrimSpace(address)
	if err := a.machines.SetAddress(id, address); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Address, m.Off = address, false })
}

// MachineSetManual has a machine wait for the user at each launch.
func (a *App) MachineSetManual(id string, manual bool) error {
	if err := a.machines.SetManual(id, manual); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Manual = manual })
}

// MachineSetHidden keeps a machine out of the sidebar, or lists it again. It
// stays connected, and what runs there goes on.
func (a *App) MachineSetHidden(id string, hidden bool) error {
	if err := a.machines.SetHidden(id, hidden); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Hidden = hidden })
}

// MachineCall asks a machine's own app what a page would ask this one: for the
// settings of that computer, which name nothing that says where it is.
func (a *App) MachineCall(id, method string, args []any) (any, error) {
	raw, err := a.machines.Ask(context.Background(), id, method, args...)
	if err != nil || len(raw) == 0 {
		return nil, err
	}
	var out any
	return out, json.Unmarshal(raw, &out)
}

// MachineConnect connects to a machine now, and at every launch.
func (a *App) MachineConnect(id string) error {
	if err := a.machines.Connect(id); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Off = false })
}

// MachineAllow has a machine let this computer in, with the password there, and
// connects to it. The password goes to ssh and nowhere else.
func (a *App) MachineAllow(id, password string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	return a.machines.Allow(ctx, id, password)
}

// MachinePublicKey is this computer's key, for a machine that takes no password.
func (a *App) MachinePublicKey(id string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return a.machines.PublicKey(ctx, id)
}

// MachineDisconnect lets go of a machine until the user connects it again. What
// it runs goes on.
func (a *App) MachineDisconnect(id string) error {
	if err := a.machines.Disconnect(id); err != nil {
		return err
	}
	return a.saveMachine(id, func(m *config.MachineMeta) { m.Off = true })
}

// MachineUpdate puts this app's host on a machine now, ending what runs there.
func (a *App) MachineUpdate(id string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
	defer cancel()
	return a.machines.Update(ctx, id)
}

// MachineRemove takes a machine out of the app. With uninstall its sessions are
// ended and the host is taken off it too; its projects are never touched.
func (a *App) MachineRemove(id string, uninstall bool) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := a.machines.Remove(ctx, id, uninstall); err != nil {
		return err
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.Machines = slices.DeleteFunc(slices.Clone(cfg.Machines), func(m config.MachineMeta) bool { return m.ID == id })
	})
}

// MachineFolders lists the folders in one on a machine, to pick a project from.
// Without a path it is the home folder.
func (a *App) MachineFolders(id, path string) (HostFolders, error) {
	var out HostFolders
	raw, err := a.machines.Ask(context.Background(), id, "HostFolders", path)
	if err != nil {
		return out, err
	}
	return out, json.Unmarshal(raw, &out)
}

// MachineAgents are the agents on a machine, and those it could have.
func (a *App) MachineAgents(id string) ([]agentcli.CLIInfo, error) {
	out := []agentcli.CLIInfo{}
	raw, err := a.machines.Ask(context.Background(), id, "ListAgentCLIs")
	if err != nil {
		return out, err
	}
	return out, json.Unmarshal(raw, &out)
}

// MachineAgentInstalls says which agents on a machine are installed and signed in.
func (a *App) MachineAgentInstalls(id string) ([]AgentCLIInstall, error) {
	out := []AgentCLIInstall{}
	raw, err := a.machines.Ask(context.Background(), id, "AgentCLIInstalls", false)
	if err != nil {
		return out, err
	}
	return out, json.Unmarshal(raw, &out)
}

// MachineInstallAgent installs an agent on a machine, in a terminal there. It
// gives the terminal's session.
func (a *App) MachineInstallAgent(id, adapterID string) (string, error) {
	return a.machineTerminal(id, "RunAgentCLIInstaller", adapterID)
}

// MachineSignInAgent signs in to an agent on a machine, in a terminal there:
// this computer's sign-ins are never sent over.
func (a *App) MachineSignInAgent(id, adapterID string) (string, error) {
	session, err := a.machineTerminal(id, "RunAgentSignInAway", adapterID)
	if err != nil && strings.Contains(err.Error(), "has no RunAgentSignInAway") {
		// A Qterm from before there was one.
		return a.machineTerminal(id, "RunAgentSignIn", adapterID)
	}
	return session, err
}

func (a *App) machineTerminal(id, method, adapterID string) (string, error) {
	raw, err := a.machines.Ask(context.Background(), id, method, adapterID)
	if err != nil {
		return "", err
	}
	var sessionID string
	return sessionID, json.Unmarshal(raw, &sessionID)
}

// machineNews is what a host would tell the user of, for the app they are at.
type machineNews struct {
	Tag       string      `json:"tag"`
	Kind      notify.Kind `json:"kind,omitempty"`
	SessionID string      `json:"sessionId,omitempty"`
	Title     string      `json:"title,omitempty"`
	Body      string      `json:"body,omitempty"`
	Failed    bool        `json:"failed,omitempty"`
	Silent    bool        `json:"silent,omitempty"`
	Approval  bool        `json:"approval,omitempty"`
	// Gone: what was told under this tag is settled.
	Gone bool `json:"gone,omitempty"`
}

// tellMachineNews tells the user what happened in a session on a machine, by
// the same rules as for one here. An approval is opened rather than answered
// on the spot: the request itself is in the session.
func (a *App) tellMachineNews(n machineNews) {
	if a.store == nil || n.Tag == "" {
		return
	}
	if n.Gone {
		a.withdraw(n.Tag)
		return
	}
	cfg := a.store.Get()
	enabled := config.NotifyAgentEnabled(cfg)
	if n.Kind == notify.KindCommandDone {
		enabled = config.NotifyCommandEnabled(cfg)
	}
	if !notify.Should(notify.Decision{
		Kind: n.Kind, SessionID: n.SessionID, AppActive: a.appIsFront(), FocusedID: a.focusedSession(),
		Enabled: enabled, Now: time.Now(),
	}) {
		return
	}
	kind := sessionNews{kind: n.Kind, failed: n.Failed}.alertKind()
	a.announce(announcement{
		tag: n.Tag, kind: kind, title: n.Title, body: n.Body, sessionID: n.SessionID,
		from: a.machines.NameOf(n.SessionID), silent: n.Silent,
	})
}

// mediaDir keeps the pictures and videos brought from machines to be shown.
func (a *App) mediaDir() string { return filepath.Join(a.store.DataDir(), "machines", "media") }

// bringMedia makes what a machine says of its media files something this
// computer can show: the links in it lead to the machine itself, which nothing
// here can reach, so each file is brought over and served from here.
func (a *App) bringMedia(ctx context.Context, answer json.RawMessage) json.RawMessage {
	var files []localmedia.File
	lone := json.Unmarshal(answer, &files) != nil
	if lone {
		files = make([]localmedia.File, 1)
		if json.Unmarshal(answer, &files[0]) != nil {
			return answer
		}
	}
	for i := range files {
		files[i].URL = a.bringFile(ctx, files[i].Path)
	}
	var out json.RawMessage
	if lone {
		out, _ = json.Marshal(files[0])
	} else {
		out, _ = json.Marshal(files)
	}
	return out
}

func (a *App) bringFile(ctx context.Context, path string) string {
	arg, _ := json.Marshal(path)
	raw, ok, err := a.machines.Route(ctx, "FsReadMediaAbsolute", []json.RawMessage{arg})
	var file fsx.MediaRead
	if !ok || err != nil || json.Unmarshal(raw, &file) != nil || file.Data == "" {
		return ""
	}
	data, err := base64.StdEncoding.DecodeString(file.Data)
	if err != nil || os.MkdirAll(a.mediaDir(), 0o700) != nil {
		return ""
	}
	name := sha256.Sum256([]byte(path))
	at := filepath.Join(a.mediaDir(), hex.EncodeToString(name[:12])+strings.ToLower(filepath.Ext(path)))
	if fsx.WriteFileAtomic(at, data, 0o600) != nil {
		return ""
	}
	granted, _ := a.media.Grant(at)
	return granted.URL
}
