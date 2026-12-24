package agentcli

import (
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/shellenv"
)

// CLIInstall says whether one agent's own CLI is on this machine and how to
// install it when it isn't.
type CLIInstall struct {
	AdapterID string `json:"adapterId"`
	Installed bool   `json:"installed"`
	// Command installs it, empty when the vendor has only a download page.
	Command string `json:"command"`
	// AuthStatus is connected, not-signed-in or unknown, for installed CLIs.
	AuthStatus string `json:"authStatus,omitempty"`
	// AuthDetail is the account, or "API key".
	AuthDetail string `json:"authDetail,omitempty"`
}

// installsCacheTTL keeps the PATH walk and the sign-in checks off every
// caller; an install made from the app asks fresh as soon as its terminal
// finishes.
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
// An id that isn't an agent's counts as installed.
func CLIInstalled(id string) bool {
	for _, it := range CLIInstalls(false) {
		if it.AdapterID == id {
			return it.Installed
		}
	}
	return true
}

func lookInstalls() []CLIInstall {
	list := AgentAdapters()
	env := ShellEnv()
	out := make([]CLIInstall, len(list))
	var wg sync.WaitGroup
	for i, a := range list {
		out[i] = CLIInstall{AdapterID: a.ID(), Installed: core.CLIPresent(a), Command: core.CLIInstallCommand(a)}
		if !out[i].Installed {
			continue
		}
		// Some checks ask the CLI itself, so they run side by side.
		wg.Add(1)
		go func() {
			defer wg.Done()
			auth := core.AuthOf(a, env)
			out[i].AuthStatus, out[i].AuthDetail = auth.Status, auth.Detail
		}()
	}
	wg.Wait()
	return out
}

// ShellEnv looks variables up in the user's shell environment: an app opened
// from the Dock has none of the keys their shell sets.
func ShellEnv() core.Env {
	vars := shellenv.Env(core.UserHomeDir())
	return func(key string) string {
		for _, kv := range vars {
			if v, ok := strings.CutPrefix(kv, key+"="); ok {
				return v
			}
		}
		return ""
	}
}

// isAgentAdapter is false for the plain shell, which is never an agent.
func isAgentAdapter(a core.Adapter) bool { return a.ID() != "plain" }

// IsOptIn reports an agent the app keeps no hooks or plugin in. It is offered
// only once its CLI is on this machine, so the long tail doesn't fill lists.
func IsOptIn(id string) bool {
	a, ok := Find(id)
	return ok && isAgentAdapter(a) && a.RelayPath() == ""
}

// CLIInstallFor returns one adapter's install row, without its sign-in state.
func CLIInstallFor(id string) (CLIInstall, bool) {
	a, ok := Find(id)
	if !ok || !isAgentAdapter(a) {
		return CLIInstall{}, false
	}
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

// SignedIn asks one adapter, now, whether its CLI is signed in.
func SignedIn(id string) bool {
	a, ok := Find(id)
	return ok && core.AuthOf(a, ShellEnv()).Status == core.AuthConnected
}
