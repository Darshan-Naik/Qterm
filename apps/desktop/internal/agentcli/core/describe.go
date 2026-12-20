package core

// Description is what Settings › Providers shows about an agent beyond its name.
type Description struct {
	Text     string `json:"description,omitempty"`
	Homepage string `json:"homepage,omitempty"`
	// Featured providers rank first in lists.
	Featured bool `json:"featured,omitempty"`
	// Icon names the mark drawn for the provider, when it isn't its id.
	Icon string `json:"icon,omitempty"`
	// SignInCommand signs the user in to the agent, for a chat that needs it.
	SignInCommand string `json:"signInCommand,omitempty"`
}

// Describer is implemented by adapters that describe themselves.
type Describer interface {
	Describe() Description
}

// DescriptionOf returns the adapter's description, or an empty one.
func DescriptionOf(a Adapter) Description {
	if d, ok := a.(Describer); ok && d != nil {
		return d.Describe()
	}
	return Description{}
}

// OptIn is implemented by adapters that are offered only once their CLI is
// on this machine: the long tail of providers the app can drive but most
// users never install. Built-in adapters are always offered.
type OptIn interface {
	OptIn() bool
}

// IsOptIn reports whether the adapter is offered only once installed.
func IsOptIn(a Adapter) bool {
	o, ok := a.(OptIn)
	return ok && o != nil && o.OptIn()
}

// Sign-in states for an agent's own CLI.
const (
	AuthConnected   = "connected"
	AuthNotSignedIn = "not-signed-in"
	AuthUnknown     = "unknown"
)

// AuthStatus says whether the agent's CLI has credentials on this machine.
// Detail is who or what it's signed in with, when known.
type AuthStatus struct {
	Status string `json:"status"`
	Detail string `json:"detail,omitempty"`
}
