package machines

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"

	"qterm/internal/config"
)

// A port on a machine opened here, by an ssh of its own, so that a server
// running there is at localhost in this computer's browser. It is kept for as
// long as the machine is connected, and taken up again when it is back.

// Forward is one such port.
type Forward struct {
	Port int `json:"port"`
	// Local is the port here that leads to it: the same one when it was free.
	Local int `json:"local"`
	// Open: it can be connected to.
	Open bool `json:"open"`
	// Problem is why it isn't.
	Problem string `json:"problem,omitempty"`
}

type forwards struct {
	mu sync.Mutex
	// want is every port to keep forwarded, with the local one it last had.
	want map[int]int
	live map[int]*forward
	up   bool // the machine is connected
}

type forward struct {
	Forward
	stop context.CancelFunc
	// settled closes once it is open, or isn't going to be for now.
	settled chan struct{}
	ended   chan struct{}
}

const (
	forwardWithin = 25 * time.Second
	// portsTried is how many past the one wanted are looked at for a free one.
	portsTried = 100
)

func portsOf(meta config.MachineMeta) map[int]int {
	out := map[int]int{}
	for _, p := range meta.Ports {
		out[p.Port] = p.Local
	}
	return out
}

// Forward opens a port of a machine's here and says which one leads to it. local
// is the one wanted, 0 for the same. Already open, it stays as it is.
func (m *Manager) Forward(ctx context.Context, id string, port, local int) (Forward, error) {
	mc := m.find(id)
	if mc == nil {
		return Forward{}, errUnknown
	}
	if port < 1 || port > 65535 || local < 0 || local > 65535 {
		return Forward{}, errors.New("A port is a number from 1 to 65535.")
	}
	if _, err := mc.connected(); err != nil {
		return Forward{}, err
	}
	mc.ports.mu.Lock()
	old := mc.ports.live[port]
	again := old != nil && (local != 0 && local != old.Local || old.Problem != "")
	mc.ports.mu.Unlock()
	if again {
		mc.endForward(port)
	}
	mc.ports.mu.Lock()
	if local != 0 || mc.ports.want[port] == 0 {
		mc.ports.want[port] = local
	}
	f := mc.startLocked(port)
	mc.ports.mu.Unlock()
	if f == nil {
		return Forward{}, fmt.Errorf("%s isn't connected.", mc.name())
	}
	m.opts.portsChanged(id)
	select {
	case <-f.settled:
	case <-ctx.Done():
		return Forward{}, ctx.Err()
	}
	mc.ports.mu.Lock()
	now := f.Forward
	mc.ports.mu.Unlock()
	if !now.Open {
		return now, errors.New(now.Problem)
	}
	return now, nil
}

// StopForward closes a port that was opened here.
func (m *Manager) StopForward(id string, port int) error {
	mc := m.find(id)
	if mc == nil {
		return errUnknown
	}
	mc.ports.mu.Lock()
	delete(mc.ports.want, port)
	mc.ports.mu.Unlock()
	mc.endForward(port)
	m.opts.portsChanged(id)
	return nil
}

// Forwards are the ports of a machine's kept open here, by port.
func (m *Manager) Forwards(id string) []Forward {
	out := []Forward{}
	mc := m.find(id)
	if mc == nil {
		return out
	}
	mc.ports.mu.Lock()
	defer mc.ports.mu.Unlock()
	for _, port := range slices.Sorted(maps.Keys(mc.ports.want)) {
		if f := mc.ports.live[port]; f != nil {
			out = append(out, f.Forward)
		} else {
			out = append(out, Forward{Port: port, Local: mc.ports.want[port]})
		}
	}
	return out
}

func (o Options) portsChanged(id string) {
	if o.PortsChanged != nil {
		o.PortsChanged(id)
	}
}

func (mc *machine) startForwards() {
	mc.ports.mu.Lock()
	defer mc.ports.mu.Unlock()
	mc.ports.up = true
	for port := range mc.ports.want {
		mc.startLocked(port)
	}
}

func (mc *machine) stopForwards() {
	mc.ports.mu.Lock()
	mc.ports.up = false
	ports := slices.Collect(maps.Keys(mc.ports.live))
	mc.ports.mu.Unlock()
	for _, port := range ports {
		mc.endForward(port)
	}
	if len(ports) > 0 {
		mc.m.opts.portsChanged(mc.id)
	}
}

// endForward lets go of a port and waits until it is free again.
func (mc *machine) endForward(port int) {
	mc.ports.mu.Lock()
	f := mc.ports.live[port]
	delete(mc.ports.live, port)
	mc.ports.mu.Unlock()
	if f != nil {
		f.stop()
		<-f.ended
	}
}

// startLocked starts keeping a port open, unless it is; nil while the machine
// isn't connected.
func (mc *machine) startLocked(port int) *forward {
	if !mc.ports.up {
		return nil
	}
	if f := mc.ports.live[port]; f != nil {
		return f
	}
	if mc.ports.live == nil {
		mc.ports.live = map[int]*forward{}
	}
	ctx, stop := context.WithCancel(context.Background())
	f := &forward{Forward: Forward{Port: port}, stop: stop, settled: make(chan struct{}), ended: make(chan struct{})}
	mc.ports.live[port] = f
	go mc.keepForward(ctx, f)
	return f
}

func (mc *machine) keepForward(ctx context.Context, f *forward) {
	defer close(f.ended)
	settle := sync.OnceFunc(func() { close(f.settled) })
	defer settle()
	tell := func(change func(*Forward)) {
		mc.ports.mu.Lock()
		before := f.Forward
		change(&f.Forward)
		changed := f.Forward != before
		mc.ports.mu.Unlock()
		if changed {
			mc.m.opts.portsChanged(mc.id)
		}
	}
	for try := 0; ; try++ {
		mc.ports.mu.Lock()
		wanted := mc.ports.want[f.Port]
		mc.ports.mu.Unlock()
		err := errNoneFree
		if local := freePort(wanted, f.Port); local != 0 {
			mc.ports.mu.Lock()
			if _, still := mc.ports.want[f.Port]; still {
				mc.ports.want[f.Port] = local
			}
			mc.ports.mu.Unlock()
			tell(func(f *Forward) { f.Local = local })
			err = mc.forwardOnce(ctx, local, f.Port, func() {
				try = 0
				tell(func(f *Forward) { f.Open, f.Problem = true, "" })
				settle()
			})
		}
		if ctx.Err() != nil {
			return
		}
		tell(func(f *Forward) { f.Open, f.Problem = false, err.Error() })
		settle()
		select {
		case <-ctx.Done():
			return
		case <-time.After(waits[min(try, len(waits)-1)]):
		}
	}
}

var errNoneFree = errors.New("No port is free here for it.")

// forwardOnce runs one ssh to its end, and says when its port can be used.
func (mc *machine) forwardOnce(ctx context.Context, local, port int, open func()) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	// Short, as a socket's path has to be.
	dir, err := os.MkdirTemp("/tmp", "qterm-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	socket := filepath.Join(dir, "s")
	cmd := mc.m.shell.holding(ctx, mc.meta.Address, socket)
	errs := &tail{}
	cmd.Stderr = errs
	cmd.WaitDelay = time.Second
	cmd.Cancel = func() error { return cmd.Process.Signal(syscall.SIGTERM) }
	if err := cmd.Start(); err != nil {
		return err
	}
	ended := make(chan error, 1)
	go func() { ended <- cmd.Wait() }()
	giveUp := func(err error) error {
		cancel()
		<-ended
		return err
	}
	deadline := time.After(forwardWithin)
	for {
		if _, err := os.Stat(socket); err == nil {
			break
		}
		select {
		case err := <-ended:
			return whyNoForward(ctx, mc.meta.Address, err, errs.String())
		case <-deadline:
			return giveUp(errors.New("The machine isn't answering. It may be off or asleep."))
		case <-time.After(50 * time.Millisecond):
		}
	}
	if said, err := mc.m.shell.lead(ctx, socket, local, port).CombinedOutput(); err != nil {
		if ctx.Err() == nil && !isFree(local) {
			return giveUp(errors.New("The port was taken by something else here."))
		}
		return giveUp(whyNoForward(ctx, mc.meta.Address, err, string(said)))
	}
	if refuses(local, errs) {
		return giveUp(errors.New("That computer's SSH doesn't allow forwarding ports."))
	}
	open()
	return whyNoForward(ctx, mc.meta.Address, <-ended, errs.String())
}

// refuses reports whether the machine turns connections down by its rules, which
// it says only once one is made.
func refuses(local int, errs *tail) bool {
	conn, err := net.DialTimeout("tcp", loopback(local), time.Second)
	if err != nil {
		return false
	}
	defer conn.Close()
	// Turned down, it is closed at once; a server waits to be asked something.
	_ = conn.SetReadDeadline(time.Now().Add(300 * time.Millisecond))
	_, _ = conn.Read(make([]byte, 1))
	return strings.Contains(errs.String(), "administratively prohibited")
}

func whyNoForward(ctx context.Context, address string, err error, said string) error {
	switch {
	case err == nil || errors.As(err, new(*exec.ExitError)) && strings.TrimSpace(said) == "":
		return errors.New("The connection was lost. Trying again.")
	}
	return explain(ctx, address, err, said)
}

func loopback(port int) string { return fmt.Sprintf("127.0.0.1:%d", port) }

// freePort is the port here to lead to one there: the one it had, the same one,
// or the next that is free. Below 1024 are the system's, so 80 becomes 8080.
func freePort(wanted, port int) int {
	if wanted != 0 && isFree(wanted) {
		return wanted
	}
	first := port
	if first < 1024 {
		first += 8000
	}
	for at := first; at < first+portsTried && at <= 65535; at++ {
		if isFree(at) {
			return at
		}
	}
	return 0
}

// isFree reports whether nothing here answers on a port, on either loopback: a
// browser told "localhost" may take whichever it likes.
func isFree(port int) bool {
	for _, host := range []string{"127.0.0.1", "::1"} {
		if conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, fmt.Sprint(port)), 300*time.Millisecond); err == nil {
			_ = conn.Close()
			return false
		}
	}
	l, err := net.Listen("tcp", loopback(port))
	if err != nil {
		return false
	}
	return l.Close() == nil
}
