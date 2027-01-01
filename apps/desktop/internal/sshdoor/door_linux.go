package sshdoor

import (
	"os"
	"strconv"
	"strings"

	"golang.org/x/sys/unix"
)

func peerPID(fd int) int {
	cred, err := unix.GetsockoptUcred(fd, unix.SOL_SOCKET, unix.SO_PEERCRED)
	if err != nil {
		return 0
	}
	return int(cred.Pid)
}

// hidden is another user's process on a system that doesn't show those.
const hidden = "?"

func look(pid int) (proc, bool) {
	raw, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/status")
	if err != nil {
		// Everything of the user's own can be seen, so above it is a login.
		return proc{root: true, name: hidden}, pid > 1
	}
	var p proc
	for line := range strings.Lines(string(raw)) {
		key, value, _ := strings.Cut(line, ":")
		words := strings.Fields(value)
		if len(words) == 0 {
			continue
		}
		switch key {
		case "Name":
			p.name = words[0]
		case "PPid":
			p.parent, _ = strconv.Atoi(words[0])
		case "Uid":
			p.root = words[0] == "0"
		}
	}
	return p, true
}

// serves: a name alone is anyone's to take, but not as root.
func serves(p proc) bool {
	if !p.root {
		return false
	}
	switch p.name {
	case hidden, "dropbear", "tailscaled":
		return true
	}
	return strings.HasPrefix(p.name, "sshd")
}
