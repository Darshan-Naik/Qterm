// Package openports says which of the user's programs are listening for
// connections on this computer: the servers they have running.
package openports

import (
	"cmp"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
)

// Port is one a program of the user's listens on.
type Port struct {
	Port int `json:"port"`
	// Program is what listens there.
	Program string `json:"program,omitempty"`
	// Folder is the one it was started in.
	Folder string `json:"folder,omitempty"`
}

// firstOpen is the lowest port a user's own program can listen on.
const firstOpen = 1024

// List gives the servers the user has running, by port: what was started in a
// folder under their home. What the system or an app keeps open is left out, and
// so is this process.
func List(ctx context.Context) ([]Port, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, err
	}
	var found []listener
	if runtime.GOOS == "linux" {
		found, err = fromProc("/proc", os.Getuid())
	} else {
		found, err = fromLsof(ctx, os.Getuid())
	}
	if err != nil {
		return nil, err
	}
	return servers(found, home, os.Getpid()), nil
}

type listener struct {
	Port
	pid int
}

func servers(found []listener, home string, self int) []Port {
	// A temporary home, or a Mac's, can be written in two ways.
	homes := []string{home}
	if real, err := filepath.EvalSymlinks(home); err == nil && real != home {
		homes = append(homes, real)
	}
	out := []Port{}
	for _, l := range found {
		under := slices.ContainsFunc(homes, func(h string) bool {
			rel, err := filepath.Rel(h, l.Folder)
			return err == nil && rel != "." && !strings.HasPrefix(rel, "..") && !strings.HasPrefix(rel, "Library"+string(filepath.Separator))
		})
		if l.pid == self || l.Port.Port < firstOpen || l.Folder == "" || !under {
			continue
		}
		if !slices.ContainsFunc(out, func(p Port) bool { return p.Port == l.Port.Port }) {
			out = append(out, l.Port)
		}
	}
	slices.SortFunc(out, func(a, b Port) int { return cmp.Compare(a.Port, b.Port) })
	return out
}

// ── Linux ───────────────────────────────────────────────────────────────────

// fromProc reads them from the kernel's tables.
func fromProc(proc string, uid int) ([]listener, error) {
	byInode := map[string]int{}
	for _, table := range []string{"tcp", "tcp6"} {
		raw, err := os.ReadFile(filepath.Join(proc, "net", table))
		if err != nil {
			continue // no IPv6, say
		}
		for inode, port := range listeningIn(string(raw), uid) {
			byInode[inode] = port
		}
	}
	if len(byInode) == 0 {
		return nil, nil
	}
	dirs, err := os.ReadDir(proc)
	if err != nil {
		return nil, err
	}
	var out []listener
	for _, d := range dirs {
		pid, err := strconv.Atoi(d.Name())
		if err != nil {
			continue
		}
		dir := filepath.Join(proc, d.Name())
		// Not the user's: it can't be read.
		fds, err := os.ReadDir(filepath.Join(dir, "fd"))
		if err != nil {
			continue
		}
		for _, fd := range fds {
			to, _ := os.Readlink(filepath.Join(dir, "fd", fd.Name()))
			inode, ok := strings.CutPrefix(to, "socket:[")
			port, listens := byInode[strings.TrimSuffix(inode, "]")]
			if !ok || !listens {
				continue
			}
			comm, _ := os.ReadFile(filepath.Join(dir, "comm"))
			cwd, _ := os.Readlink(filepath.Join(dir, "cwd"))
			out = append(out, listener{pid: pid, Port: Port{Port: port, Program: strings.TrimSpace(string(comm)), Folder: cwd}})
		}
	}
	return out, nil
}

// listeningIn reads the ports a user listens on out of a /proc/net/tcp table, by
// the socket's inode.
func listeningIn(table string, uid int) map[string]int {
	const listening = "0A"
	out := map[string]int{}
	for line := range strings.Lines(table) {
		f := strings.Fields(line)
		if len(f) < 10 || f[3] != listening || f[7] != strconv.Itoa(uid) {
			continue
		}
		_, hex, ok := strings.Cut(f[1], ":")
		port, err := strconv.ParseUint(hex, 16, 16)
		if ok && err == nil {
			out[f[9]] = int(port)
		}
	}
	return out
}

// ── macOS ───────────────────────────────────────────────────────────────────

func fromLsof(ctx context.Context, uid int) ([]listener, error) {
	// It ends with an error when it finds nothing, and when one process of many
	// can't be read.
	said, _ := exec.CommandContext(ctx, "/usr/sbin/lsof", "-nP", "-a", "-u", strconv.Itoa(uid), "-iTCP", "-sTCP:LISTEN", "-Fpcn").Output()
	found := readLsof(string(said))
	if len(found) == 0 {
		return nil, ctx.Err()
	}
	pids := map[string]bool{}
	for _, l := range found {
		pids[strconv.Itoa(l.pid)] = true
	}
	list := make([]string, 0, len(pids))
	for pid := range pids {
		list = append(list, pid)
	}
	said, _ = exec.CommandContext(ctx, "/usr/sbin/lsof", "-nP", "-a", "-d", "cwd", "-p", strings.Join(list, ","), "-Fpn").Output()
	folders := map[int]string{}
	eachField(string(said), func(pid int, kind byte, value string) {
		if kind == 'n' {
			folders[pid] = value
		}
	})
	for i := range found {
		found[i].Folder = folders[found[i].pid]
	}
	return found, ctx.Err()
}

func readLsof(said string) []listener {
	var out []listener
	program := ""
	eachField(said, func(pid int, kind byte, value string) {
		switch kind {
		case 'c':
			program = value
		case 'n': // *:3000, 127.0.0.1:3000 or [::1]:3000
			if port, err := strconv.Atoi(value[strings.LastIndexByte(value, ':')+1:]); err == nil {
				out = append(out, listener{pid: pid, Port: Port{Port: port, Program: program}})
			}
		}
	})
	return out
}

// eachField goes through what lsof -F prints: a field a line, the first letter
// saying which.
func eachField(said string, each func(pid int, kind byte, value string)) {
	pid := 0
	for line := range strings.Lines(said) {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if line[0] == 'p' {
			pid, _ = strconv.Atoi(line[1:])
			continue
		}
		each(pid, line[0], line[1:])
	}
}
