package sshdoor

import (
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/unix"
)

func peerPID(fd int) int {
	pid, err := unix.GetsockoptInt(fd, unix.SOL_LOCAL, unix.LOCAL_PEERPID)
	if err != nil {
		return 0
	}
	return pid
}

// From <sys/proc_info.h>.
const (
	procInfoCallPIDInfo = 2
	procPIDPathInfo     = 11
	procPathMax         = 4 * 1024
)

// pathOf is the program a process runs. What ps shows instead is a name that
// it can set itself, which ssh's server does.
func pathOf(pid int) string {
	buf := make([]byte, procPathMax)
	_, _, errno := unix.Syscall6(unix.SYS_PROC_INFO, procInfoCallPIDInfo, uintptr(pid), procPIDPathInfo, 0,
		uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if errno != 0 {
		return ""
	}
	return unix.ByteSliceToString(buf)
}

func look(pid int) (proc, bool) {
	info, err := unix.SysctlKinfoProc("kern.proc.pid", pid)
	if err != nil {
		return proc{}, false
	}
	return proc{parent: int(info.Eproc.Ppid), root: info.Eproc.Ucred.Uid == 0, name: pathOf(pid)}, true
}

// serves: macOS's own ssh server is known by where it is, which nothing but
// the system can write to. Tailscale's runs as root.
func serves(p proc) bool {
	dir, name := filepath.Split(p.name)
	switch dir {
	case "/usr/sbin/", "/usr/libexec/":
		return strings.HasPrefix(name, "sshd")
	}
	return p.root && (strings.HasPrefix(name, "sshd") || name == "tailscaled")
}
