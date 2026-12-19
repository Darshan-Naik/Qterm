package appext

import (
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The per-session breakdown is one `ps` listing of every process, folded
// into groups by walking down from this process: a session or terminal owns
// its pty's shell and everything under it. Chat agents have no pty (they are
// plain children of the app), so they are recognised by the session id every
// agent is launched with in its environment. Nothing runs on a clock: the
// caller asks while the numbers are on screen.

// UsageSession is one session or terminal that can own processes.
type UsageSession struct {
	ID        string
	Name      string
	ProjectID string
	Terminal  bool // a plain terminal rather than an agent session
}

// UsageOwners is what the app knows about who owns which process.
type UsageOwners struct {
	Sessions []UsageSession
	PTYPids  map[int]string // shell pid → session id
}

const sessionEnvVar = "QTERM_SESSION_ID"

var sessionEnvRE = regexp.MustCompile(`(?:^|\s)` + sessionEnvVar + `=(\S+)`)

var (
	ownersMu sync.RWMutex
	ownersFn func() UsageOwners

	envMu    sync.Mutex
	envByPid = map[int]string{} // pid → session id ("" = none); a process's env never changes

	breakdownMu      sync.Mutex
	breakdownPending *breakdownCall
)

type breakdownCall struct {
	done   chan struct{}
	groups []SystemUsageGroup
}

// SetUsageOwners wires the app's session and pty ownership into the breakdown.
func SetUsageOwners(fn func() UsageOwners) {
	ownersMu.Lock()
	ownersFn = fn
	ownersMu.Unlock()
}

type usageProc struct {
	pid, ppid int
	cpu       float64
	rss       uint64
}

// parsePS reads `ps -axo pid=,ppid=,pcpu=,rss=` output.
func parsePS(out string) []usageProc {
	procs := make([]usageProc, 0, 512)
	for _, line := range strings.Split(out, "\n") {
		f := strings.Fields(line)
		if len(f) < 4 {
			continue
		}
		pid, e1 := strconv.Atoi(f[0])
		ppid, e2 := strconv.Atoi(f[1])
		cpu, _ := strconv.ParseFloat(f[2], 64)
		rss, e3 := strconv.ParseUint(f[3], 10, 64)
		if e1 != nil || e2 != nil || e3 != nil {
			continue
		}
		procs = append(procs, usageProc{pid: pid, ppid: ppid, cpu: cpu, rss: rss * 1024})
	}
	return procs
}

func runPS(args ...string) string {
	cmd := exec.Command("/bin/ps", args...)
	done := make(chan struct{})
	var out []byte
	go func() {
		out, _ = cmd.Output()
		close(done)
	}()
	select {
	case <-done:
		return string(out)
	case <-time.After(5 * time.Second):
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		<-done
		return ""
	}
}

// resolveSessionEnv reads the session id from the environment of pids not yet
// seen. Only that one variable is kept; the rest is never stored.
func resolveSessionEnv(pids []int, alive map[int]usageProc) {
	envMu.Lock()
	defer envMu.Unlock()
	for pid := range envByPid {
		if _, ok := alive[pid]; !ok {
			delete(envByPid, pid)
		}
	}
	var unknown []string
	for _, pid := range pids {
		if _, ok := envByPid[pid]; !ok {
			unknown = append(unknown, strconv.Itoa(pid))
			envByPid[pid] = ""
		}
	}
	if len(unknown) == 0 {
		return
	}
	out := runPS("eww", "-o", "pid=,command=", "-p", strings.Join(unknown, ","))
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		head, _, _ := strings.Cut(line, " ")
		pid, err := strconv.Atoi(head)
		if err != nil {
			continue
		}
		if m := sessionEnvRE.FindStringSubmatch(line); m != nil {
			envByPid[pid] = m[1]
		}
	}
}

type usageOwner struct{ kind, id string }

var (
	ownerApp   = usageOwner{kind: "app", id: "app"}
	ownerOther = usageOwner{kind: "other", id: "other"}
)

// groupUsage folds processes into owner groups walking down from root.
func groupUsage(procs []usageProc, root int, owned map[int]usageOwner, cores int) []SystemUsageGroup {
	children := make(map[int][]int, len(procs))
	byPid := make(map[int]usageProc, len(procs))
	for _, p := range procs {
		byPid[p.pid] = p
		children[p.ppid] = append(children[p.ppid], p.pid)
	}
	type frame struct {
		pid   int
		owner usageOwner
	}
	groups := map[usageOwner]*SystemUsageGroup{}
	seen := map[int]bool{}
	stack := []frame{{pid: root, owner: ownerApp}}
	for len(stack) > 0 {
		f := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if seen[f.pid] {
			continue
		}
		seen[f.pid] = true
		if p, ok := byPid[f.pid]; ok {
			g := groups[f.owner]
			if g == nil {
				g = &SystemUsageGroup{Kind: f.owner.kind, ID: f.owner.id}
				groups[f.owner] = g
			}
			g.CPUPercent += p.cpu
			g.MemoryBytes += p.rss
			g.Processes++
		}
		for _, child := range children[f.pid] {
			// What the app itself started (helpers, servers) is "other"
			// unless a session owns it.
			inherited := f.owner
			if f.pid == root {
				inherited = ownerOther
			}
			if o, ok := owned[child]; ok {
				inherited = o
			}
			stack = append(stack, frame{pid: child, owner: inherited})
		}
	}
	if cores < 1 {
		cores = 1
	}
	out := make([]SystemUsageGroup, 0, len(groups))
	for _, g := range groups {
		// ps reports percent of one core; a share of the whole machine reads
		// against the total and can't pass 100.
		g.CPUPercent = min(100, g.CPUPercent/float64(cores))
		out = append(out, *g)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].CPUPercent != out[j].CPUPercent {
			return out[i].CPUPercent > out[j].CPUPercent
		}
		return out[i].MemoryBytes > out[j].MemoryBytes
	})
	return out
}

func computeBreakdown() []SystemUsageGroup {
	if runtime.GOOS == "windows" {
		return []SystemUsageGroup{}
	}
	procs := parsePS(runPS("-axo", "pid=,ppid=,pcpu=,rss="))
	if len(procs) == 0 {
		return []SystemUsageGroup{}
	}
	ownersMu.RLock()
	fn := ownersFn
	ownersMu.RUnlock()
	var owners UsageOwners
	if fn != nil {
		owners = fn()
	}
	meta := make(map[string]UsageSession, len(owners.Sessions))
	for _, s := range owners.Sessions {
		meta[s.ID] = s
	}
	ownerOf := func(id string) (usageOwner, bool) {
		s, ok := meta[id]
		if !ok {
			return usageOwner{}, false
		}
		if s.Terminal {
			return usageOwner{kind: "terminal", id: id}, true
		}
		return usageOwner{kind: "session", id: id}, true
	}
	owned := map[int]usageOwner{}
	for pid, id := range owners.PTYPids {
		if o, ok := ownerOf(id); ok {
			owned[pid] = o
		}
	}
	root := os.Getpid()
	alive := make(map[int]usageProc, len(procs))
	var direct []int
	for _, p := range procs {
		alive[p.pid] = p
		if p.ppid == root {
			if _, ok := owned[p.pid]; !ok {
				direct = append(direct, p.pid)
			}
		}
	}
	resolveSessionEnv(direct, alive)
	envMu.Lock()
	for _, pid := range direct {
		if id := envByPid[pid]; id != "" {
			if o, ok := ownerOf(id); ok {
				owned[pid] = o
			}
		}
	}
	envMu.Unlock()
	groups := groupUsage(procs, root, owned, runtime.NumCPU())
	for i := range groups {
		if s, ok := meta[groups[i].ID]; ok && groups[i].Kind != "app" && groups[i].Kind != "other" {
			name, project := s.Name, s.ProjectID
			groups[i].Name = &name
			if project != "" {
				groups[i].ProjectID = &project
			}
		}
	}
	return groups
}

// usageBreakdown shares one listing between callers asking at once.
func usageBreakdown() []SystemUsageGroup {
	breakdownMu.Lock()
	if call := breakdownPending; call != nil {
		breakdownMu.Unlock()
		<-call.done
		return call.groups
	}
	call := &breakdownCall{done: make(chan struct{})}
	breakdownPending = call
	breakdownMu.Unlock()

	call.groups = computeBreakdown()

	breakdownMu.Lock()
	breakdownPending = nil
	breakdownMu.Unlock()
	close(call.done)
	return call.groups
}
