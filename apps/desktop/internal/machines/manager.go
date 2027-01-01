package machines

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/hostlink"
)

// Status is how the app stands with a machine. None of them says anything of
// what runs there: a machine out of reach may be hard at work.
type Status string

const (
	Off        Status = "off"
	Connecting Status = "connecting"
	Installing Status = "installing"
	Connected  Status = "connected"
	// Unreachable is tried again by itself, Refused only when asked.
	Unreachable   Status = "unreachable"
	StatusRefused Status = "refused"
)

// State is a machine as the app shows it.
type State struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Address string `json:"address"`
	Status  Status `json:"status"`
	// Problem is why it isn't connected.
	Problem string `json:"problem,omitempty"`
	// SignIn is set when that is because the machine doesn't know this computer,
	// and Login is who it was asked for there.
	SignIn SignIn `json:"signIn,omitempty"`
	Login  string `json:"login,omitempty"`
	OS     string `json:"os,omitempty"`
	Arch   string `json:"arch,omitempty"`
	// Manual is set when it isn't connected to by itself at launch.
	Manual bool `json:"manual,omitempty"`
	// Hidden is set when it isn't listed in the sidebar.
	Hidden  bool   `json:"hidden,omitempty"`
	Version string `json:"version,omitempty"`
	// UpdateWaiting is set while the machine runs another build of the host
	// than this app's, and is too busy to be restarted on it.
	UpdateWaiting bool `json:"updateWaiting,omitempty"`
	// App is set when it is the app itself that answers there, which keeps
	// itself up to date and isn't this one's to remove.
	App bool `json:"app,omitempty"`
	// Home is the home folder there, by its name here.
	Home string `json:"home,omitempty"`
}

// Options are what a Manager needs of the app.
type Options struct {
	// SSH is the ssh to run, "ssh" when empty.
	SSH   string
	Hosts *Hosts
	// DataDir keeps what each machine last listed, to show while it is away.
	DataDir string
	// Self is this app's own host (hostlink.Host.Run), not to be taken for a
	// machine.
	Self string
	// Event hands on an event from a machine, named as things are here.
	Event func(name string, data json.RawMessage)
	// Changed is called when a machine's state changes.
	Changed func()
	// PortsChanged is called when what is forwarded from a machine does.
	PortsChanged func(id string)
}

// Manager keeps the connections to the user's machines.
type Manager struct {
	opts  Options
	shell shell

	mu       sync.RWMutex
	machines []*machine
}

// listed are what the app shows of every machine together, kept here so that
// showing it never waits on one of them.
type listed struct {
	Sessions []json.RawMessage `json:"sessions"`
	Archived []json.RawMessage `json:"archived"`
	Projects []json.RawMessage `json:"projects"`
}

type machine struct {
	names
	m    *Manager
	meta config.MachineMeta

	mu      sync.Mutex
	state   State
	client  *hostlink.Client
	home    string
	lists   listed
	ids     map[string]bool // of its sessions and projects
	active  map[string]json.RawMessage
	stop    context.CancelFunc // of the loop that keeps it connected
	stopped chan struct{}
	refresh refresher
	ports   forwards
}

// New makes a manager of no machines.
func New(opts Options) *Manager {
	return &Manager{opts: opts, shell: shell{program: opts.SSH, apps: appPlaces}}
}

// Start takes up the saved machines.
func (m *Manager) Start(saved []config.MachineMeta) {
	for _, meta := range saved {
		mc := m.hold(meta)
		mc.loadLists()
		if !meta.Off && !meta.Manual {
			mc.connect()
		}
	}
}

// Stop lets go of every machine. What they run goes on.
func (m *Manager) Stop() {
	for _, mc := range m.all() {
		mc.disconnect(Off)
	}
}

func (m *Manager) hold(meta config.MachineMeta) *machine {
	mc := &machine{
		names: names{meta.ID}, m: m, meta: meta, ids: map[string]bool{}, active: map[string]json.RawMessage{},
		state: State{ID: meta.ID, Name: meta.Name, Address: meta.Address, Status: Off, Manual: meta.Manual, Hidden: meta.Hidden},
	}
	mc.refresh.run = func() { mc.reload() }
	mc.ports.want = portsOf(meta)
	m.mu.Lock()
	m.machines = append(m.machines, mc)
	m.mu.Unlock()
	return mc
}

func (m *Manager) all() []*machine {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return slices.Clone(m.machines)
}

func (m *Manager) find(id string) *machine {
	for _, mc := range m.all() {
		if mc.id == id {
			return mc
		}
	}
	return nil
}

var errItsApp = errors.New("That computer has Qterm itself, which is looked after there.")

func (mc *machine) isApp() bool {
	mc.mu.Lock()
	defer mc.mu.Unlock()
	return mc.state.App
}

var errUnknown = errors.New("That machine isn't in Qterm.")

// NewMachine makes up a machine to add, with an id none of the others has.
func (m *Manager) NewMachine(name, address string) (config.MachineMeta, error) {
	address = strings.TrimSpace(address)
	if err := CheckAddress(address); err != nil {
		return config.MachineMeta{}, err
	}
	for _, mc := range m.all() {
		if mc.meta.Address == address {
			return config.MachineMeta{}, fmt.Errorf("That machine is here already, as %s.", mc.meta.Name)
		}
	}
	if name = strings.TrimSpace(name); name == "" {
		_, host, ok := strings.Cut(address, "@")
		if !ok {
			host = address
		}
		name = host
	}
	return config.MachineMeta{
		ID:   slug(name, func(id string) bool { return m.find(id) != nil }),
		Name: name, Address: address, AddedAt: time.Now(),
	}, nil
}

// Add takes up a machine and starts connecting to it.
func (m *Manager) Add(meta config.MachineMeta) { m.hold(meta).connect() }

// Rename gives a machine another name. Its id stays.
func (m *Manager) Rename(id, name string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.mu.Lock()
	mc.meta.Name, mc.state.Name = name, name
	mc.mu.Unlock()
	m.opts.Changed()
	return nil
}

// SetManual has a machine wait to be told before it is connected to at launch.
func (m *Manager) SetManual(id string, manual bool) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.set(func(s *State) { s.Manual = manual })
	return nil
}

// SetHidden keeps a machine out of the sidebar, or lists it again.
func (m *Manager) SetHidden(id string, hidden bool) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.set(func(s *State) { s.Hidden = hidden })
	return nil
}

// SetAddress has a machine be somewhere else from now on, and connects there.
// It is the same one: what is on it keeps its names here.
func (m *Manager) SetAddress(id, address string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	if err := CheckAddress(address); err != nil {
		return err
	}
	for _, other := range m.all() {
		if other != mc && other.meta.Address == address {
			return fmt.Errorf("That machine is here already, as %s.", other.name())
		}
	}
	// Nothing reads the address once the connection is let go.
	mc.disconnect(Connecting)
	mc.meta.Address = address
	mc.set(func(s *State) { s.Address = address })
	mc.connect()
	return nil
}

// Connect connects to a machine now, whatever it was waiting for.
func (m *Manager) Connect(id string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.disconnect(Connecting)
	mc.connect()
	return nil
}

// Allow has a machine let this computer in from now on, with the password there,
// and connects to it. The password is used for that alone.
func (m *Manager) Allow(ctx context.Context, id, password string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	if err := m.shell.allow(ctx, mc.meta.Address, password); err != nil {
		return err
	}
	return m.Connect(id)
}

// PublicKey is what a machine has to be given to let this computer in.
func (m *Manager) PublicKey(ctx context.Context, id string) (string, error) {
	mc := m.find(id)
	if mc == nil {
		return "", errUnknown
	}
	return m.shell.publicKey(ctx, mc.meta.Address)
}

// Disconnect lets go of a machine until told otherwise.
func (m *Manager) Disconnect(id string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.disconnect(Off)
	return nil
}

// Update puts this app's host on the machine and restarts it there, which ends
// what its sessions are doing.
func (m *Manager) Update(ctx context.Context, id string) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	if mc.isApp() {
		return errItsApp
	}
	mc.disconnect(Installing)
	err := m.shell.install(ctx, mc.meta.Address, m.opts.Hosts)
	if err == nil {
		err = m.shell.stop(ctx, mc.meta.Address)
	}
	mc.connect()
	return err
}

// Remove forgets a machine. With uninstall, its sessions are ended and the
// host is taken off it first, and it is kept if that can't be done.
func (m *Manager) Remove(ctx context.Context, id string, uninstall bool) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	if uninstall && mc.isApp() {
		return errItsApp
	}
	if uninstall {
		mc.disconnect(Connecting)
		if err := m.shell.uninstall(ctx, mc.meta.Address); err != nil {
			mc.connect()
			return err
		}
	}
	mc.disconnect(Off)
	m.mu.Lock()
	m.machines = slices.DeleteFunc(m.machines, func(x *machine) bool { return x == mc })
	m.mu.Unlock()
	_ = os.Remove(mc.listsPath())
	m.opts.Changed()
	m.opts.Event("projects:changed", nil)
	m.opts.Event("sessions:changed", nil)
	return nil
}

// States are all machines as they stand.
func (m *Manager) States() []State {
	all := m.all()
	out := make([]State, 0, len(all))
	for _, mc := range all {
		mc.mu.Lock()
		out = append(out, mc.state)
		mc.mu.Unlock()
	}
	return out
}

func (mc *machine) set(change func(*State)) {
	mc.mu.Lock()
	before := mc.state
	change(&mc.state)
	changed := mc.state != before
	mc.mu.Unlock()
	if changed {
		mc.m.opts.Changed()
	}
}

// connect keeps the machine connected until disconnect.
func (mc *machine) connect() {
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	mc.mu.Lock()
	if mc.stop != nil {
		mc.mu.Unlock()
		cancel()
		return
	}
	mc.stop, mc.stopped = cancel, stopped
	mc.mu.Unlock()
	go func() {
		defer close(stopped)
		mc.keep(ctx)
	}()
}

func (mc *machine) disconnect(as Status) {
	mc.mu.Lock()
	stop, stopped := mc.stop, mc.stopped
	mc.stop, mc.stopped = nil, nil
	mc.mu.Unlock()
	if stop != nil {
		stop()
		<-stopped
	}
	mc.set(func(s *State) {
		s.Status, s.Problem, s.UpdateWaiting, s.SignIn, s.Login = as, "", false, "", ""
	})
}

// waits are between tries: quick at first, for a network that blinked.
var waits = []time.Duration{time.Second, 2 * time.Second, 5 * time.Second, 15 * time.Second, 30 * time.Second, time.Minute}

// updateLook is how often a machine waiting to be updated is looked at again.
const updateLook = 2 * time.Minute

func (mc *machine) keep(ctx context.Context) {
	for try := 0; ; try++ {
		mc.set(func(s *State) {
			if s.Status != Unreachable {
				s.Status = Connecting
			}
		})
		client, err := mc.open(ctx)
		if ctx.Err() != nil {
			if client != nil {
				client.Close()
			}
			return
		}
		if err == nil {
			again, answered := false, mc.hold(client)
			if answered {
				try = -1
				again = mc.watch(ctx, client)
			}
			mc.letGo()
			if ctx.Err() != nil {
				return
			}
			if again {
				continue
			}
			err = errors.New("The connection was lost. Trying again.")
			if !answered {
				err = errNoAnswer
			}
		}
		var refused *Refused
		if errors.As(err, &refused) {
			mc.set(func(s *State) {
				s.Status, s.Problem, s.SignIn, s.Login = StatusRefused, refused.Message, refused.SignIn, refused.Login
			})
			<-ctx.Done()
			return
		}
		mc.set(func(s *State) { s.Status, s.Problem = Unreachable, err.Error() })
		select {
		case <-ctx.Done():
			return
		case <-time.After(waits[min(max(try, 0), len(waits)-1)]):
		}
	}
}

// openWithin is how long a machine has to answer, its host started and all.
const openWithin = 75 * time.Second

// open connects to the machine, putting the host there first if it has none.
func (mc *machine) open(ctx context.Context) (*hostlink.Client, error) {
	client, err := mc.dial(ctx)
	if errors.Is(err, errNoHost) {
		mc.set(func(s *State) { s.Status, s.Problem = Installing, "" })
		if err := mc.m.shell.install(ctx, mc.meta.Address, mc.m.opts.Hosts); err != nil {
			return nil, err
		}
		client, err = mc.dial(ctx)
	}
	if err != nil {
		return nil, err
	}
	if who := mc.m.already(mc, client.Hello.Run); who != "" {
		client.Close()
		return nil, &Refused{Message: who}
	}
	if client.Hello.Protocol != hostlink.Protocol {
		client.Close()
		if client.Hello.App {
			return nil, &Refused{Message: "The Qterm on that computer and this one are too far apart to work together. Update both."}
		}
		return nil, &Refused{Message: "The Qterm on this machine is too different from this one. Update it, which ends its sessions."}
	}
	return client, nil
}

// already says who a connection really leads to, when that is here already.
// Everything on it would be listed twice, under the same ids.
func (m *Manager) already(mc *machine, run string) string {
	if run == "" {
		return ""
	}
	if run == m.opts.Self {
		return "That is this computer."
	}
	for _, other := range m.all() {
		if other == mc {
			continue
		}
		other.mu.Lock()
		same := other.client != nil && other.client.Hello.Run == run
		name := other.state.Name
		other.mu.Unlock()
		if same {
			return "That is the same computer as " + name + "."
		}
	}
	return ""
}

func (mc *machine) dial(ctx context.Context) (*hostlink.Client, error) {
	ctx, cancel := context.WithTimeout(ctx, openWithin)
	defer cancel()
	st, err := mc.m.shell.attach(mc.meta.Address)
	if err != nil {
		return nil, err
	}
	client, err := hostlink.Dial(ctx, st, mc.onEvent)
	if err != nil {
		_ = st.Close()
		var no *hostlink.Refusal
		if errors.As(err, &no) {
			return nil, &Refused{Message: no.Why}
		}
		if why := st.why(mc.meta.Address); why != nil && ctx.Err() == nil {
			return nil, why
		}
		if errors.Is(err, context.DeadlineExceeded) {
			return nil, errNoAnswer
		}
		return nil, err
	}
	return client, nil
}

var errNoAnswer = errors.New("The machine isn't answering. It may be off or asleep.")

// hold takes a connection as the machine's. False when nothing came back over
// it: one that took the call and then says nothing isn't there to be worked with.
func (mc *machine) hold(client *hostlink.Client) bool {
	mc.mu.Lock()
	mc.client, mc.home = client, client.Hello.Home
	mc.mu.Unlock()
	// What changed while it was away, before it is shown as back.
	if !mc.reload() {
		return false
	}
	waiting := mc.outdated(client)
	mc.set(func(s *State) {
		s.Status, s.Problem, s.UpdateWaiting = Connected, "", waiting
		s.App = client.Hello.App
		s.Arch = client.Hello.Arch
		s.OS, s.Version, s.Home = client.Hello.OS, client.Hello.Version, mc.path(client.Hello.Home)
	})
	mc.startForwards()
	// Whatever shows one of its sessions missed what it did meanwhile.
	id, _ := json.Marshal(mc.id)
	mc.m.opts.Event(BackEvent, id)
	return true
}

// BackEvent says a machine is connected again, by its id: what was being shown
// of it has to be read anew.
const BackEvent = "machine:back"

func (mc *machine) letGo() {
	mc.stopForwards()
	mc.mu.Lock()
	client := mc.client
	mc.client = nil
	mc.mu.Unlock()
	if client != nil {
		client.Close()
	}
}

// outdated reports whether the machine runs another build than this app's.
func (mc *machine) outdated(client *hostlink.Client) bool {
	if mc.m.opts.Hosts == nil || client.Hello.App {
		return false
	}
	ours := mc.m.opts.Hosts.build(client.Hello.OS + "-" + client.Hello.Arch)
	return ours != "" && ours != client.Hello.Build
}

// watch sits with a connected machine. True when it was let go to be updated.
func (mc *machine) watch(ctx context.Context, client *hostlink.Client) (updated bool) {
	look := time.NewTimer(5 * time.Second)
	defer look.Stop()
	if !mc.outdated(client) {
		look.Stop()
	}
	for {
		select {
		case <-ctx.Done():
			return false
		case <-client.Done():
			return false
		case <-look.C:
			if mc.updateIfIdle(ctx, client) {
				return true
			}
			look.Reset(updateLook)
		}
	}
}

// updateIfIdle moves the machine to this app's build when nothing would be cut
// short by it: no agent at work or waiting on the user, no command running.
func (mc *machine) updateIfIdle(ctx context.Context, client *hostlink.Client) bool {
	ask, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	raw, err := client.Call(ask, "HostBusy")
	var busy bool
	if err != nil || json.Unmarshal(raw, &busy) != nil || busy {
		return false
	}
	if err := mc.m.shell.install(ctx, mc.meta.Address, mc.m.opts.Hosts); err != nil {
		return false
	}
	return mc.m.shell.stop(ctx, mc.meta.Address) == nil
}

// connected is the machine's client, or why there is none.
func (mc *machine) connected() (*hostlink.Client, error) {
	mc.mu.Lock()
	defer mc.mu.Unlock()
	if mc.client == nil {
		return nil, fmt.Errorf("%s isn't connected.", mc.state.Name)
	}
	return mc.client, nil
}

func (mc *machine) listsPath() string {
	return filepath.Join(mc.m.opts.DataDir, "machines", mc.id+".json")
}

func (mc *machine) loadLists() {
	raw, err := os.ReadFile(mc.listsPath())
	if err != nil {
		return
	}
	var lists listed
	if json.Unmarshal(raw, &lists) == nil {
		mc.keepLists(lists)
	}
}

func (mc *machine) keepLists(lists listed) {
	ids := map[string]bool{}
	for _, list := range [][]json.RawMessage{lists.Sessions, lists.Archived, lists.Projects} {
		for _, raw := range list {
			var item struct {
				ID string `json:"id"`
			}
			if json.Unmarshal(raw, &item) == nil && item.ID != "" {
				ids[item.ID] = true
			}
		}
	}
	mc.mu.Lock()
	mc.lists, mc.ids = lists, ids
	mc.mu.Unlock()
}

func (mc *machine) saveLists(lists listed) {
	raw, err := json.Marshal(lists)
	if err != nil {
		return
	}
	path := mc.listsPath()
	if os.MkdirAll(filepath.Dir(path), 0o700) == nil {
		_ = fsx.WriteFileAtomic(path, raw, 0o600)
	}
}
