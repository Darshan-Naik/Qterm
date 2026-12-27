package core

// CLIInstaller is implemented by adapters whose own command-line tool the app
// can install for the user (the agent itself, not the qterm plugin).
type CLIInstaller interface {
	// CLIInstallCommand is the shell command that installs the agent's CLI.
	CLIInstallCommand() string
}

// CLIInstallCommand returns the adapter's install command, or "" when the app
// has no way to install it.
func CLIInstallCommand(a Adapter) string {
	if i, ok := a.(CLIInstaller); ok && i != nil {
		return i.CLIInstallCommand()
	}
	return ""
}

// CLIPresent reports whether the adapter's CLI binary is on the user's PATH.
func CLIPresent(a Adapter) bool {
	_, ok := a.Available()
	return ok
}

// HookRegistrar is implemented by adapters whose hooks live in a shared
// config file the CLI reads, rather than inside the qterm plugin. EnsureHooks
// re-registers them for a connected CLI; it writes only when they changed.
type HookRegistrar interface {
	EnsureHooks() error
}

// HookChecker is implemented by adapters whose hooks depend on the CLI's
// version: HooksOutdated reports that connecting it again would add some.
type HookChecker interface {
	HooksOutdated() bool
}

// StopReporter is implemented by adapters whose hooks can say that the user
// stopped a turn.
type StopReporter interface {
	ReportsStops() bool
}
