package procs

import (
	"bufio"
	"bytes"
	"context"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Proc is one OS process row.
type Proc struct {
	PID  int
	PPID int
	Comm string // executable name (basename)
	Args string // full command line when available
	// Started is when it began, good to the second.
	Started time.Time
	// Foreground is the process group in front in its terminal, 0 when it has
	// none.
	Foreground int
}

// List returns pid/ppid/comm for running processes (best-effort).
func List() ([]Proc, error) {
	return listOS()
}

// Descendants returns PIDs under root (not including root), BFS.
func Descendants(root int, all []Proc) []Proc {
	byParent := make(map[int][]Proc, len(all))
	for _, p := range all {
		byParent[p.PPID] = append(byParent[p.PPID], p)
	}
	out := make([]Proc, 0, 8)
	queue := []int{root}
	seen := map[int]struct{}{root: {}}
	for len(queue) > 0 {
		pid := queue[0]
		queue = queue[1:]
		for _, child := range byParent[pid] {
			if _, ok := seen[child.PID]; ok {
				continue
			}
			seen[child.PID] = struct{}{}
			out = append(out, child)
			queue = append(queue, child.PID)
		}
	}
	return out
}

// MatchBinary reports whether a process looks like one of the given binaries.
func MatchBinary(p Proc, binaries []string) bool {
	base := strings.ToLower(filepath.Base(strings.TrimSpace(p.Comm)))
	args := strings.ToLower(p.Args)
	for _, b := range binaries {
		want := strings.ToLower(filepath.Base(strings.TrimSpace(b)))
		if want == "" {
			continue
		}
		if base == want {
			return true
		}
		// npm/node wrappers often show comm=node; args still contain …/bin/claude.
		if args != "" {
			if strings.Contains(args, "/"+want+" ") || strings.HasSuffix(args, "/"+want) {
				return true
			}
			// Bare first argv token.
			fields := strings.Fields(args)
			if len(fields) > 0 && filepath.Base(fields[0]) == want {
				return true
			}
		}
	}
	return false
}

func shellName(comm string) string {
	b := strings.ToLower(filepath.Base(strings.TrimSpace(comm)))
	return strings.TrimPrefix(b, "-")
}

// IsShellName reports login/interactive shells that are not a "running task".
func IsShellName(comm string) bool {
	switch shellName(comm) {
	case "zsh", "bash", "sh", "fish", "nu", "pwsh", "powershell", "powershell.exe", "ksh", "dash", "login":
		return true
	default:
		return false
	}
}

// CommandLabel is a short name for a process (claude from node …/bin/claude).
func CommandLabel(p Proc) string {
	base := strings.TrimPrefix(filepath.Base(strings.TrimSpace(p.Comm)), "-")
	low := strings.ToLower(base)
	switch low {
	case "node", "nodejs", "python", "python3", "ruby", "perl":
		fields := strings.Fields(p.Args)
		for i := 1; i < len(fields); i++ {
			f := fields[i]
			if strings.HasPrefix(f, "-") {
				continue
			}
			return filepath.Base(f)
		}
	}
	return base
}

// Name is a process's executable name as the system shows it.
func Name(p Proc) string { return filepath.Base(strings.TrimSpace(p.Comm)) }

const maxActiveCommands = 5

// ActiveCommands lists non-shell descendant commands under a terminal shell.
func ActiveCommands(shellPID int, all []Proc) []string {
	if shellPID <= 0 {
		return nil
	}
	seen := make(map[string]struct{}, 4)
	out := make([]string, 0, 4)
	for _, k := range Descendants(shellPID, all) {
		if IsShellName(k.Comm) && IsShellName(CommandLabel(k)) {
			continue
		}
		name := CommandLabel(k)
		if name == "" || IsShellName(name) {
			continue
		}
		key := strings.ToLower(name)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, name)
		if len(out) >= maxActiveCommands {
			break
		}
	}
	return out
}

// parsePS reads `ps -o pid=,ppid=,tpgid=,etime=,args=` rows, as of now.
func parsePS(out []byte, now time.Time) []Proc {
	sc := bufio.NewScanner(bytes.NewReader(out))
	// Long command lines
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	list := make([]Proc, 0, 256)
	for sc.Scan() {
		pid, rest := cutField(sc.Text())
		ppid, rest := cutField(rest)
		front, rest := cutField(rest)
		ran, args := cutField(rest)
		comm, _ := cutField(args)
		p := Proc{Comm: comm, Args: strings.TrimSpace(args)}
		var err1, err2 error
		p.PID, err1 = strconv.Atoi(pid)
		p.PPID, err2 = strconv.Atoi(ppid)
		if err1 != nil || err2 != nil || comm == "" {
			continue
		}
		if n, err := strconv.Atoi(front); err == nil && n > 0 {
			p.Foreground = n
		}
		if d, ok := parseElapsed(ran); ok {
			p.Started = now.Add(-d)
		}
		list = append(list, p)
	}
	return list
}

func cutField(s string) (field, rest string) {
	s = strings.TrimLeft(s, " \t")
	if i := strings.IndexAny(s, " \t"); i >= 0 {
		return s[:i], s[i:]
	}
	return s, ""
}

// parseElapsed reads ps's [[dd-]hh:]mm:ss.
func parseElapsed(s string) (time.Duration, bool) {
	days := 0
	if d, clock, ok := strings.Cut(s, "-"); ok {
		n, err := strconv.Atoi(d)
		if err != nil {
			return 0, false
		}
		days, s = n, clock
	}
	secs := 0
	for _, part := range strings.Split(s, ":") {
		n, err := strconv.Atoi(part)
		if err != nil {
			return 0, false
		}
		secs = secs*60 + n
	}
	return time.Duration(days)*24*time.Hour + time.Duration(secs)*time.Second, true
}

// listTimeout bounds a listing on a machine too busy to answer.
const listTimeout = 5 * time.Second

func runPS(args ...string) ([]Proc, error) {
	ctx, cancel := context.WithTimeout(context.Background(), listTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "ps", args...)
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return parsePS(out, time.Now()), nil
}
