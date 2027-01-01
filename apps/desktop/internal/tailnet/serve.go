package tailnet

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"strconv"
)

// What Tailscale itself answers for this computer on the user's network
// (`tailscale serve`): an https port of its own, with what comes there handed to
// a program on this computer. Only ever `serve`, which the network alone
// reaches. Its sibling `funnel` opens a port to the whole internet, and nothing
// here runs it.

// Served is what this computer serves, the user's own entries included.
type Served struct{ all []serveWire }

// serveWire is what `tailscale serve status --json` answers, as far as it is read.
type serveWire struct {
	TCP map[string]json.RawMessage
	// Web is by name and port: "mac.tail1.ts.net:443".
	Web map[string]struct {
		Handlers map[string]struct{ Proxy string }
	}
	AllowFunnel map[string]bool
	// Foreground are those of a `tailscale serve` still running in a terminal.
	Foreground map[string]serveWire
}

// ReadServed asks what is served. Nothing is, when Tailscale has no such thing.
func ReadServed(ctx context.Context) (Served, error) {
	out, err := Run(ctx, "serve", "status", "--json")
	if err != nil {
		return Served{}, err
	}
	var w serveWire
	if err := json.Unmarshal(out, &w); err != nil {
		// Not known is not the same as nothing: what is there may be the user's.
		return Served{}, errors.New("Tailscale answered something that can't be read.")
	}
	s := Served{all: []serveWire{w}}
	for _, f := range w.Foreground {
		s.all = append(s.all, f)
	}
	return s, nil
}

// Taken reports whether anything is at a port, whoever put it there.
func (s Served) Taken(port int) bool {
	for _, w := range s.all {
		if _, ok := w.TCP[strconv.Itoa(port)]; ok {
			return true
		}
		for at := range w.Web {
			if portOf(at) == port {
				return true
			}
		}
	}
	return false
}

// Ours reports whether all there is at a port hands what comes to target.
func (s Served) Ours(port int, target string) bool {
	found := false
	for _, w := range s.all {
		for at, web := range w.Web {
			if portOf(at) != port {
				continue
			}
			for mount, h := range web.Handlers {
				if mount != "/" || h.Proxy != target {
					return false
				}
				found = true
			}
		}
	}
	return found
}

// Public reports whether the internet can reach a port.
func (s Served) Public(port int) bool {
	for _, w := range s.all {
		for at, on := range w.AllowFunnel {
			if on && portOf(at) == port {
				return true
			}
		}
	}
	return false
}

func portOf(hostport string) int {
	_, port, _ := net.SplitHostPort(hostport)
	n, _ := strconv.Atoi(port)
	return n
}

// Serve has the network's computers find target ("http://127.0.0.1:1234") at an
// https port of this one, until Unserve. Look at what is there first: an entry
// of the user's at that port would be replaced.
func Serve(ctx context.Context, port int, target string) error {
	_, err := Run(ctx, "serve", "--bg", "--yes", "--https="+strconv.Itoa(port), "--set-path=/", target)
	return err
}

// Unserve takes that entry away, and no other at the port.
func Unserve(ctx context.Context, port int) error {
	_, err := Run(ctx, "serve", "--yes", "--https="+strconv.Itoa(port), "--set-path=/", "off")
	return err
}
