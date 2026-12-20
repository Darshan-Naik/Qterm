package agentcli

import (
	"sync"
	"time"

	"qterm/internal/agentcli/cli/catalog"
	"qterm/internal/agentcli/core"
)

// CLIInstall says whether one agent's own CLI is on this machine and how to
// install it when it isn't.
type CLIInstall struct {
	AdapterID string `json:"adapterId"`
	Installed bool   `json:"installed"`
	Command   string `json:"command"`
	// AuthStatus says whether an installed CLI is signed in (connected,
	// not-signed-in, unknown); AuthDetail is who as, when known.
	AuthStatus string `json:"authStatus,omitempty"`
	AuthDetail string `json:"authDetail,omitempty"`
}

// installsCacheTTL keeps the PATH walk off every caller; an install made from
// the app asks fresh as soon as its terminal finishes.
const installsCacheTTL = 30 * time.Second

type installsLook struct {
	done chan struct{}
	list []CLIInstall
}

var installsState struct {
	mu      sync.Mutex
	at      time.Time
	list    []CLIInstall
	looking *installsLook
}

// CLIInstalls lists agent adapters that can be installed and whether each is.
// Callers asking at once share one look; fresh skips the cache and doesn't
// join a look that may have started before the install it asks about.
func CLIInstalls(fresh bool) []CLIInstall {
	s := &installsState
	s.mu.Lock()
	if !fresh && s.list != nil && time.Since(s.at) < installsCacheTTL {
		out := append([]CLIInstall(nil), s.list...)
		s.mu.Unlock()
		return out
	}
	if !fresh && s.looking != nil {
		look := s.looking
		s.mu.Unlock()
		<-look.done
		return append([]CLIInstall(nil), look.list...)
	}
	look := &installsLook{done: make(chan struct{})}
	s.looking = look
	s.mu.Unlock()

	if fresh {
		catalog.ForgetPresence()
	}
	look.list = lookInstalls()

	s.mu.Lock()
	s.list, s.at = look.list, time.Now()
	if s.looking == look {
		s.looking = nil
	}
	s.mu.Unlock()
	close(look.done)
	return append([]CLIInstall(nil), look.list...)
}

// CLIInstalled reports (from the cache when warm) whether an adapter's CLI is present.
// Adapters the app can't install count as installed.
func CLIInstalled(id string) bool {
	for _, it := range CLIInstalls(false) {
		if it.AdapterID == id {
			return it.Installed
		}
	}
	return true
}

// lookInstalls checks every agent at once: PATH is walked in-process, and
// a sign-in check only runs for a CLI that is there.
func lookInstalls() []CLIInstall {
	var targets []core.Adapter
	for _, a := range All() {
		if isAgentAdapter(a) && core.CLIInstallCommand(a) != "" {
			targets = append(targets, a)
		}
	}
	out := make([]CLIInstall, len(targets))
	var wg sync.WaitGroup
	for i, a := range targets {
		wg.Add(1)
		go func(i int, a core.Adapter) {
			defer wg.Done()
			out[i] = installRow(a)
		}(i, a)
	}
	wg.Wait()
	return out
}

func installRow(a core.Adapter) CLIInstall {
	row := CLIInstall{AdapterID: a.ID(), Installed: core.CLIPresent(a), Command: core.CLIInstallCommand(a)}
	if row.Installed {
		auth := CheckAuth(a.ID())
		row.AuthStatus, row.AuthDetail = auth.Status, auth.Detail
	}
	return row
}

// isAgentAdapter is false for the plain shell, which is never an agent.
func isAgentAdapter(a core.Adapter) bool { return a.ID() != "plain" }

// CLIInstallFor returns one adapter's install row.
func CLIInstallFor(id string) (CLIInstall, bool) {
	a, ok := Find(id)
	if !ok || !isAgentAdapter(a) {
		return CLIInstall{}, false
	}
	if core.CLIInstallCommand(a) == "" {
		return CLIInstall{}, false
	}
	catalog.ForgetPresence()
	return CLIInstall{AdapterID: a.ID(), Installed: core.CLIPresent(a), Command: core.CLIInstallCommand(a)}, true
}

// AgentAdapters lists every agent adapter, never the plain shell.
func AgentAdapters() []core.Adapter {
	out := []core.Adapter{}
	for _, a := range All() {
		if isAgentAdapter(a) {
			out = append(out, a)
		}
	}
	return out
}

// ForgetPresence makes the next look for an agent's CLI walk PATH again,
// after an install or an explicit rescan.
func ForgetPresence() { catalog.ForgetPresence() }

// IsOptIn reports whether the agent is offered only once its CLI is installed.
func IsOptIn(id string) bool {
	a, ok := Find(id)
	return ok && core.IsOptIn(a)
}
