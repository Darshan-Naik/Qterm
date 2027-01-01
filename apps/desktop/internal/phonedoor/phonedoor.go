// Package phonedoor lets the user's own devices use this Qterm from anywhere:
// it opens a door of its own (webdoor.Outside, which says who gets in), and has
// the user's Tailscale bring their devices to it. Nothing of it is on a server
// of ours, and nothing but the user's network reaches it.
//
// What it holds to:
//   - Off until the user turns it on, and off closes it all at once.
//   - The door listens on this computer alone. Tailscale carries it with `serve`,
//     which the network alone reaches. It is never opened to the internet
//     (`funnel`): it isn't turned on at a port that is, and is turned off when
//     one becomes so. The ports it takes are ones Tailscale doesn't allow that for.
//   - What the user serves themselves is left as it is: it takes a port nothing
//     is at, and removes only the entry that hands on to its own door.
//   - Quitting removes the entry. One left by a crash leads nowhere, as the door
//     is at another port of this computer each time, and is put right at the next
//     start.
//   - What is saved isn't a setting: no page, agent or extension is given a way
//     to change it (see ownWindowOnly in app_phone.go).
package phonedoor

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"rsc.io/qr"

	"qterm/internal/fsx"
	"qterm/internal/tailnet"
	"qterm/internal/webdoor"
)

const (
	// firstPort is where devices find it, or at one of the next few. It stays
	// the same from then on: a device's sign-in is kept under the whole address.
	firstPort  = 19543
	portsTried = 10
	// cleanWithin is how long quitting may wait for Tailscale.
	cleanWithin = 2 * time.Second
)

// How things stand.
const (
	Missing   = "missing"    // there is no Tailscale here
	SignedOut = "signed-out" // there is, off or signed out
	NoHTTPS   = "no-https"   // the network gives no certificates
	Ready     = "ready"      // it can be turned on
	TurningOn = "turning-on"
	On        = "on"
	CantBeHad = "failed" // Why says what is wrong
)

// Status is how things stand, for the page to show.
type Status struct {
	State string `json:"state"`
	// Wanted: the user turned it on, whether or not it works just now.
	Wanted bool `json:"wanted"`
	// Why is what went wrong, in Tailscale's words where it has any.
	Why string `json:"why"`
	// Address is where devices find it.
	Address string   `json:"address"`
	Devices []Device `json:"devices"`
}

// Device is one that was let in. Times are in ms.
type Device struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	AddedAt int64  `json:"addedAt"`
	SeenAt  int64  `json:"seenAt"`
	// Here: it has a page open now.
	Here bool `json:"here"`
}

// Invite lets one device in, once.
type Invite struct {
	Address string `json:"address"`
	// Until is in ms.
	Until int64 `json:"until"`
	// Code is the address as a QR code: a string a row, "1" where it is dark.
	Code []string `json:"code"`
}

// saved is what outlives the app.
type saved struct {
	On bool `json:"on"`
	// Port is the one devices know it by.
	Port int `json:"port"`
	// Target is where the entry at Port leads, which tells ours from the user's.
	// Empty when there is none.
	Target string `json:"target"`
}

// Door is the way in from the user's other devices.
type Door struct {
	path    string
	web     *webdoor.Server
	devices *webdoor.Devices
	changed func()
	// again is how long to wait between tries at a start.
	again []time.Duration
	// within is cleanWithin, but in tests.
	within time.Duration

	// turning is held by what opens and closes it: one at a time.
	turning sync.Mutex

	mu      sync.Mutex
	kept    saved
	address string // while it is on
	login   string // whose devices it is open to
	opening bool
	why     string

	// life ends when the app quits, and with it whatever is asked of Tailscale.
	life context.Context
	end  context.CancelFunc
}

// New makes one that keeps its files in dir, and doesn't touch Tailscale. What
// web answers with must be set by then. changed is told when there is something
// new to show.
func New(dir string, web *webdoor.Server, changed func()) *Door {
	d := &Door{
		path: filepath.Join(dir, "phone.json"), web: web, changed: changed,
		devices: webdoor.ReadDevices(filepath.Join(dir, "phone-devices.json")),
		// At a login Tailscale may still be on its way.
		again:  []time.Duration{2 * time.Second, 5 * time.Second, 15 * time.Second, 30 * time.Second, time.Minute, 5 * time.Minute},
		within: cleanWithin,
	}
	d.life, d.end = context.WithCancel(context.Background())
	if raw, err := os.ReadFile(d.path); err == nil {
		_ = json.Unmarshal(raw, &d.kept)
	}
	return d
}

// Start puts things as they were left: on again, or what a crash left behind
// removed. Without either it asks Tailscale nothing.
func (d *Door) Start() {
	d.mu.Lock()
	kept := d.kept
	d.opening = kept.On
	d.mu.Unlock()
	if !kept.On {
		if kept.Target != "" {
			go func() {
				d.turning.Lock()
				defer d.turning.Unlock()
				if !d.wanted() {
					_ = d.unserve(d.life)
				}
			}()
		}
		return
	}
	go func() {
		for try := 0; ; try++ {
			d.turning.Lock()
			if !d.wanted() || d.on() {
				d.turning.Unlock()
				return
			}
			err := d.open()
			d.turning.Unlock()
			if err == nil {
				return
			}
			select {
			case <-d.life.Done():
				return
			case <-time.After(d.again[min(try, len(d.again)-1)]):
			}
		}
	}()
}

// TurnOn opens it. Nothing is changed when it can't.
func (d *Door) TurnOn() error {
	d.turning.Lock()
	defer d.turning.Unlock()
	if d.on() {
		return nil
	}
	return d.open()
}

// TurnOff closes it, lets every device's page go and takes the entry away.
func (d *Door) TurnOff() error {
	// First of all, whatever Tailscale is waiting for.
	d.web.Close()
	d.turning.Lock()
	defer d.turning.Unlock()
	d.web.Close()
	d.mu.Lock()
	d.address, d.why, d.opening = "", "", false
	d.kept.On = false
	err := d.saveLocked()
	d.mu.Unlock()
	defer d.changed()
	if err != nil {
		return fmt.Errorf("It is off, but that couldn't be saved: %w", err)
	}
	if err := d.unserve(d.life); err != nil {
		return fmt.Errorf("It is off. Tailscale still has its address, which leads nowhere: %w", err)
	}
	return nil
}

// Quit closes it until the app starts again.
func (d *Door) Quit() {
	d.end()
	d.web.Close()
	d.turning.Lock()
	defer d.turning.Unlock()
	d.web.Close()
	d.cleanUp()
}

// cleanUp takes the entry away without waiting long. With turning held.
func (d *Door) cleanUp() {
	ctx, cancel := context.WithTimeout(context.Background(), d.within)
	defer cancel()
	_ = d.unserve(ctx)
}

// Invite lets one device in, once.
func (d *Door) Invite() (Invite, error) {
	if !d.on() {
		return Invite{}, errors.New("It isn't on.")
	}
	address, until, err := d.web.Invite()
	if err != nil {
		return Invite{}, err
	}
	code, err := qr.Encode(address, qr.M)
	if err != nil {
		return Invite{}, err
	}
	rows := make([]string, code.Size)
	for y := range rows {
		row := make([]byte, code.Size)
		for x := range row {
			row[x] = '0'
			if code.Black(x, y) {
				row[x] = '1'
			}
		}
		rows[y] = string(row)
	}
	return Invite{Address: address, Until: until.UnixMilli(), Code: rows}, nil
}

// Remove takes a device off and ends the pages it has open.
func (d *Door) Remove(id string) error {
	err := d.devices.Remove(id)
	d.web.LetGo(id)
	d.changed()
	if err != nil {
		return fmt.Errorf("It is out, but that couldn't be saved, and it could come back when Qterm starts again: %w", err)
	}
	return nil
}

// Status says how things stand, and closes what shouldn't be open.
func (d *Door) Status() Status {
	out := Status{Devices: []Device{}}
	here := d.web.Joined()
	for _, o := range d.devices.List() {
		out.Devices = append(out.Devices, Device{ID: o.ID, Name: o.Name, AddedAt: o.AddedAt, SeenAt: o.SeenAt, Here: here[o.ID]})
	}
	net, err := tailnet.Read(d.life)
	// Off for a while, it carries on by itself once it is back.
	if d.on() && err == nil && net.On {
		d.check(net)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	out.Wanted = d.kept.On
	switch {
	case d.opening:
		out.State = TurningOn
	case errors.Is(err, tailnet.ErrNotInstalled):
		out.State = Missing
	case err != nil:
		out.State, out.Why = CantBeHad, err.Error()
	default:
		out.State, out.Why = fits(net)
		if out.State != Ready {
			break
		}
		if d.address != "" {
			out.State, out.Address = On, d.address
			break
		}
		// Turned on and refused, it is off again, and still says why.
		if out.Why = d.why; d.kept.On {
			out.State = CantBeHad
		}
	}
	return out
}

// fits says whether the user's Tailscale can carry it.
func fits(net tailnet.Status) (state, why string) {
	switch {
	case !net.On:
		return SignedOut, ""
	case net.Tagged || net.Login == "" || net.Self.Address == "":
		return CantBeHad, "This computer is on Tailscale as a server of nobody's, so there is no telling which devices are yours."
	case !net.HTTPS:
		return NoHTTPS, ""
	}
	return Ready, ""
}

// check looks whether what was opened is still what was meant: carried by the
// user's network, and by nothing more.
func (d *Door) check(net tailnet.Status) {
	if !d.turning.TryLock() {
		return
	}
	defer d.turning.Unlock()
	d.mu.Lock()
	kept, address, login := d.kept, d.address, d.login
	d.mu.Unlock()
	if address == "" {
		return
	}
	served, err := tailnet.ReadServed(d.life)
	if err != nil {
		return
	}
	why := ""
	switch {
	case served.Public(kept.Port):
		why = errPublic.Error()
	case login != net.Login:
		why = "This computer is signed in to Tailscale as somebody else now."
	case address != addressOf(net, kept.Port):
		why = "This computer has another name on Tailscale now. Your devices have to be added again."
	case !served.Ours(kept.Port, kept.Target):
		why = "Tailscale no longer brings your devices here."
	default:
		return
	}
	d.web.Close()
	d.cleanUp()
	d.mu.Lock()
	d.address, d.why = "", why
	d.mu.Unlock()
}

var errPublic = errors.New("Tailscale opens this port to the whole internet (Funnel). Turn that off there first.")

func addressOf(net tailnet.Status, port int) string {
	return fmt.Sprintf("https://%s:%d", net.Self.Address, port)
}

func (d *Door) on() bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.address != ""
}

// wanted reports whether the user has it on, and the app isn't quitting.
func (d *Door) wanted() bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.kept.On && d.life.Err() == nil
}

// open opens the door and has Tailscale carry it. With turning held.
func (d *Door) open() error {
	d.mu.Lock()
	d.opening, d.why = true, ""
	d.mu.Unlock()
	d.changed()
	address, login, err := d.carry()
	d.mu.Lock()
	d.opening = false
	if err != nil {
		d.why = err.Error()
	}
	d.address, d.login = address, login
	d.mu.Unlock()
	d.changed()
	return err
}

func (d *Door) carry() (address, login string, err error) {
	ctx := d.life
	net, err := tailnet.Read(ctx)
	if err != nil {
		return "", "", err
	}
	switch state, why := fits(net); state {
	case Ready:
	case SignedOut:
		return "", "", errors.New("Tailscale is off or signed out.")
	case NoHTTPS:
		return "", "", errors.New("HTTPS certificates are off for this Tailscale network.")
	default:
		return "", "", errors.New(why)
	}
	// What a crash left there leads nowhere, and would be in the way.
	if err := d.unserve(ctx); err != nil {
		return "", "", err
	}
	served, err := tailnet.ReadServed(ctx)
	if err != nil {
		return "", "", err
	}
	d.mu.Lock()
	kept := d.kept
	d.mu.Unlock()
	port, err := choosePort(served, kept.Port)
	if err != nil {
		return "", "", err
	}
	if served.Public(port) {
		return "", "", errPublic
	}
	address = addressOf(net, port)
	target, err := d.web.OpenOutside(webdoor.Outside{Address: address, Login: net.Login, Devices: d.devices, Changed: d.changed})
	if err != nil {
		return "", "", err
	}
	// Written down before it is there: what is left by a crash in between is
	// known for ours.
	d.mu.Lock()
	d.kept = saved{On: true, Port: port, Target: target}
	err = d.saveLocked()
	d.mu.Unlock()
	if err == nil {
		if err = tailnet.Serve(ctx, port, target); err == nil {
			err = carried(ctx, port, target)
		}
	}
	if err == nil {
		return address, net.Login, nil
	}
	d.web.Close()
	d.cleanUp()
	d.mu.Lock()
	d.kept.On = kept.On
	_ = d.saveLocked()
	d.mu.Unlock()
	return "", "", err
}

// carried looks whether Tailscale did as it was asked, and no more.
func carried(ctx context.Context, port int, target string) error {
	served, err := tailnet.ReadServed(ctx)
	switch {
	case err != nil:
		return err
	case served.Public(port):
		return errPublic
	case !served.Ours(port, target):
		return errors.New("Tailscale didn't take it on.")
	}
	return nil
}

// choosePort is the port devices know it by, or the first one nothing is at.
func choosePort(served tailnet.Served, known int) (int, error) {
	if known != 0 {
		if served.Taken(known) {
			return 0, fmt.Errorf("Something else is at port %d of this computer on Tailscale now, which your devices know Qterm by.", known)
		}
		return known, nil
	}
	for port := firstPort; port < firstPort+portsTried; port++ {
		if !served.Taken(port) {
			return port, nil
		}
	}
	return 0, errors.New("Every port Qterm would use on Tailscale is taken.")
}

// unserve takes our entry away, if it is there and still ours. With turning held.
func (d *Door) unserve(ctx context.Context) error {
	d.mu.Lock()
	kept := d.kept
	d.mu.Unlock()
	if kept.Target == "" {
		return nil
	}
	served, err := tailnet.ReadServed(ctx)
	if err != nil {
		return err
	}
	if served.Ours(kept.Port, kept.Target) {
		if err := tailnet.Unserve(ctx, kept.Port); err != nil {
			return err
		}
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.kept.Target = ""
	return d.saveLocked()
}

func (d *Door) saveLocked() error {
	raw, err := json.MarshalIndent(d.kept, "", "  ")
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(d.path, raw, 0o600)
}
