package core

// About is what the app shows for an agent before it has ever run: what it
// is, where to read about it, and how to sign in.
type About struct {
	Description string
	Homepage    string
	// Featured agents are listed before the rest of the catalog.
	Featured bool
	// Essential agents are offered even on a machine with no agent installed.
	Essential bool
	// SignInCommand signs the user in, in a terminal.
	SignInCommand string
	// SignInAwayCommand does when the user is at another computer, for an agent
	// whose usual sign-in ends in a browser on its own.
	SignInAwayCommand string
	// SignOutCommand signs the user out, and asks nothing.
	SignOutCommand string
	// MemoryFile is the standing-notes file the agent reads in every project.
	MemoryFile string
}

// Described is implemented by adapters that say more than their name.
type Described interface {
	About() About
}

// AboutOf returns what an adapter says about itself.
func AboutOf(a Adapter) About {
	if d, ok := a.(Described); ok && d != nil {
		return d.About()
	}
	return About{}
}
