package machines

import (
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
)

// forwarding is a manager with a connected machine whose ssh is a script: it
// holds a connection until killed, and notes each port it is asked to lead.
func forwarding(t *testing.T, ports ...config.MachinePort) (*Manager, *machine, func() string) {
	t.Helper()
	dir := t.TempDir()
	log := filepath.Join(dir, "led")
	ssh := filepath.Join(dir, "ssh")
	script := fmt.Sprintf(`#!/bin/sh
case "$*" in *"-G "*) exit 0;; *"-O forward"*) echo "$*" >> %q; exit 0;; esac
while [ $# -gt 0 ]; do [ "$1" = -S ] && : > "$2"; shift; done
exec sleep 60
`, log)
	if err := os.WriteFile(ssh, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	m := New(Options{SSH: ssh, Changed: func() {}})
	mc := m.hold(config.MachineMeta{ID: "box", Name: "Box", Address: "box", Ports: ports})
	t.Cleanup(mc.stopForwards)
	return m, mc, func() string { b, _ := os.ReadFile(log); return string(b) }
}

func TestAPortIsKeptWhileTheMachineIsConnected(t *testing.T) {
	taken, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer taken.Close()
	port := taken.Addr().(*net.TCPAddr).Port
	m, mc, led := forwarding(t, config.MachinePort{Port: port})
	if got := m.Forwards("box"); len(got) != 1 || got[0].Open {
		t.Fatalf("before it is connected: %+v", got)
	}
	mc.startForwards()
	open := func() Forward {
		t.Helper()
		for range 100 {
			if got := m.Forwards("box"); len(got) == 1 && got[0].Open {
				return got[0]
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatalf("never open: %+v", m.Forwards("box"))
		return Forward{}
	}
	first := open()
	if first.Local <= port {
		t.Errorf("led from %d, which is taken", first.Local)
	}
	if want := fmt.Sprintf("-L localhost:%d:localhost:%d", first.Local, port); !strings.Contains(led(), want) {
		t.Errorf("asked ssh for %q, want %q", led(), want)
	}

	// Lost and back: the same port leads there again.
	mc.stopForwards()
	if got := m.Forwards("box"); len(got) != 1 || got[0].Open || got[0].Local != first.Local {
		t.Fatalf("away: %+v", got)
	}
	mc.startForwards()
	if again := open(); again.Local != first.Local {
		t.Errorf("came back on %d, was %d", again.Local, first.Local)
	}
	if err := m.StopForward("box", port); err != nil || len(m.Forwards("box")) != 0 {
		t.Errorf("stopped: %+v %v", m.Forwards("box"), err)
	}
}

func TestWhichPortLeadsThere(t *testing.T) {
	if got := freePort(0, 80); got < 8080 || got > 8180 {
		t.Errorf("for 80: %d", got)
	}
	l, err := net.Listen("tcp", "[::1]:0")
	if err != nil {
		t.Skip("no IPv6 here")
	}
	defer l.Close()
	// A browser sent to localhost would find this one.
	if port := l.Addr().(*net.TCPAddr).Port; isFree(port) {
		t.Errorf("%d is answered on ::1", port)
	}
}

func TestForwardingNeedsAConnection(t *testing.T) {
	m, _, _ := forwarding(t)
	if _, err := m.Forward(t.Context(), "box", 3000, 0); err == nil {
		t.Error("forwarded from a machine that isn't connected")
	}
	if _, err := m.Forward(t.Context(), "box", 70000, 0); err == nil {
		t.Error("70000 is no port")
	}
}
