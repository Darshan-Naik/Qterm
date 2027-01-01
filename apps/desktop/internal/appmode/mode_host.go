//go:build engine

package appmode

// The build with no window, on a machine the user connected. That may be a Mac
// with the app itself on it, so it shares nothing with the app there.
const (
	IsDev      = false
	DataDir    = HostDataDir
	BridgePort = 19529
	AppTitle   = "Qterm Host"
)
