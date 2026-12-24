package core

import "regexp"

// Maintenance tells the app how to keep an agent's own CLI current: where
// its binary lives, which package it ships as, and how its vendor's own
// updater finds and installs a newer release.
type Maintenance struct {
	// Command is the binary looked up on PATH.
	Command string
	// FallbackPath is where the vendor's installer puts the binary, for when
	// PATH misses it. Empty when there is none.
	FallbackPath func() string
	// NpmPackage is the package the CLI is published as on npm, if any.
	NpmPackage string
	// MiseTool is the tool name under mise, if any.
	MiseTool string
	// MinVersion is the oldest version everything in the app works with.
	MinVersion string
	// Env is set for version probes and updates alike.
	Env map[string]string
	// Native is the vendor's own updater, for installs its installer made.
	Native *NativeUpdate
	// AutoUpdateOff reports the CLI's own "don't update me" switch, which
	// background updates honour.
	AutoUpdateOff func() bool
	// Channel is the CLI's release channel, when it has one to pick.
	Channel *ReleaseChannel
	// Casks names the Homebrew cask of each release channel, when each is a
	// cask of its own.
	Casks map[string]string
}

// NativeUpdate is a CLI's self-updater (`<cli> update`).
type NativeUpdate struct {
	Args []string
	// IsNative reports whether the binary is one the vendor's installer made.
	IsNative func(binaryPath, realPath string) bool
	// RequireWritable skips the self-updater when the binary can't be replaced.
	RequireWritable bool
	// Env is added for the update run only.
	Env func(binaryPath, realPath string) map[string]string
	// Unset names variables removed for the update run (an inherited
	// "disable updates" flag an explicit click should override).
	Unset []string
	// LatestURL is where the vendor publishes its newest version.
	LatestURL func() string
	// ParseLatest reads the version out of LatestURL's body; "" when it can't.
	ParseLatest func(body []byte) string
}

// Release channels a CLI may follow.
const (
	ChannelStable = "stable"
	ChannelLatest = "latest"
)

// ReleaseChannel reads and writes the channel the CLI's updater follows.
type ReleaseChannel struct {
	Get func() string
	Set func(channel string) error
}

// CLIMaintainer is implemented by adapters whose CLI the app can keep current.
type CLIMaintainer interface {
	CLIMaintenance() Maintenance
}

// MaintenanceFor returns the adapter's maintenance, when it has one.
func MaintenanceFor(a Adapter) (Maintenance, bool) {
	if m, ok := a.(CLIMaintainer); ok && m != nil {
		return m.CLIMaintenance(), true
	}
	return Maintenance{}, false
}

var cliVersionRE = regexp.MustCompile(`\d+(?:\.\d+)+`)

// ParseCLIVersion pulls the first dotted version out of `<cli> --version`.
func ParseCLIVersion(out string) string {
	return cliVersionRE.FindString(out)
}
