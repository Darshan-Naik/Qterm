package agentcli

import (
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// CLIInstall says whether one agent's own CLI is on this machine and how to
// install it when it isn't.
type CLIInstall struct {
	AdapterID string `json:"adapterId"`
	Installed bool   `json:"installed"`
	Command   string `json:"command"`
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

func lookInstalls() []CLIInstall {
	out := make([]CLIInstall, 0, 8)
	for _, a := range All() {
		cmd := core.CLIInstallCommand(a)
		if cmd == "" || !isAgentAdapter(a) {
			continue
		}
		out = append(out, CLIInstall{AdapterID: a.ID(), Installed: core.CLIPresent(a), Command: cmd})
	}
	return out
}

// isAgentAdapter is false for the plain shell, which is never an agent.
func isAgentAdapter(a core.Adapter) bool { return a.ID() != "plain" }

// CLIInstallFor returns one adapter's install row.
func CLIInstallFor(id string) (CLIInstall, bool) {
	a, ok := Find(id)
	if !ok || !isAgentAdapter(a) {
		return CLIInstall{}, false
	}
	cmd := core.CLIInstallCommand(a)
	if cmd == "" {
		return CLIInstall{}, false
	}
	return CLIInstall{AdapterID: a.ID(), Installed: core.CLIPresent(a), Command: cmd}, true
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
