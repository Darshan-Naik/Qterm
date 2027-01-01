// Package sshdoor tells whether whoever is at a local socket came in over ssh.
// Driving the app is for its user at another computer. The agents it runs are
// the same user here and could open the same socket, and one that did could
// approve its own requests.
package sshdoor

import (
	"errors"
	"net"
	"syscall"
)

var errNotSSH = errors.New("Only a connection over SSH can use this.")

// proc is what is known of a process on the way up from the caller.
type proc struct {
	parent int
	root   bool
	// name is its program: the whole path on a Mac, the bare name on Linux.
	name string
}

// maxDepth is further up than any login goes.
const maxDepth = 40

// Check is nil when conn's other end runs under an ssh server.
func Check(conn net.Conn) error {
	raw, ok := conn.(syscall.Conn)
	if !ok {
		return errNotSSH
	}
	rc, err := raw.SyscallConn()
	if err != nil {
		return errNotSSH
	}
	pid := 0
	if err := rc.Control(func(fd uintptr) { pid = peerPID(int(fd)) }); err != nil || pid <= 0 {
		return errNotSSH
	}
	if !underSSH(pid, look) {
		return errNotSSH
	}
	return nil
}

// underSSH walks up from pid to an ssh server. One that left its login behind
// has the system itself above it, and isn't.
func underSSH(pid int, look func(int) (proc, bool)) bool {
	for range maxDepth {
		p, ok := look(pid)
		if !ok {
			return false
		}
		if serves(p) {
			return true
		}
		if pid <= 1 || p.parent <= 0 || p.parent == pid {
			return false
		}
		pid = p.parent
	}
	return false
}
